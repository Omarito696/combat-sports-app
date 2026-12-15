"""Check open judo event revisions and report official references for review."""
import json
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode, urlsplit
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, Request, build_opener, urlopen

ARCHIVE = Path(__file__).with_name('data') / 'judo.json'
API = 'https://en.wikipedia.org/w/api.php'
HEADERS = {'User-Agent': 'CombatSportsCatalog/1.0 (Judo source review; https://github.com/Omarito696/combat-sports-app)'}


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *_args, **_kwargs):
        return None


def official_page_status(url):
    # Check publication status without downloading or parsing the page.
    try:
        request = Request(url, headers=HEADERS, method='HEAD')
        with build_opener(NoRedirect()).open(request, timeout=5) as response:
            return {'status': 'reachable', 'http_status': response.status}
    except HTTPError as error:
        with error:
            if error.code in (301, 302, 303, 307, 308):
                return {'status': 'redirect', 'http_status': error.code}
            return {'status': 'unavailable', 'http_status': error.code}
    except OSError as error:
        return {'status': 'unverified', 'reason': str(error)}


def event_report(event, now):
    url = event['officialSource']
    if urlsplit(url).hostname != 'ijf.org':
        raise ValueError('Expected a direct IJF event link')
    report = {'event': event['name'], 'date': event['date'], 'status': 'review',
              'official': {tab: f'{url}/{tab}' for tab in ('draw', 'judoka', 'contests', 'results')}}
    report['catalog_bouts'] = len(event['bouts'])
    report['catalog_completed_bouts'] = sum(bout[5] in (0, 1) or (len(bout) > 11 and (bout[11] or {}).get('shared_win', False))
                                         for bout in event['bouts'])
    if event.get('officialDraw') and event['bouts']:
        report['status'] = 'official_pairings_loaded'
    if event.get('drawAt'):
        draw_at = datetime.fromisoformat(event['drawAt'])
        report['scheduled_draw'] = {'at': event['drawAt'], 'source': event['drawScheduleSource']}
        if not report['catalog_bouts']:
            report['status'] = 'awaiting_official_draw' if now < draw_at else 'verify_official_draw'
    if event.get('status') == 'upcoming':
        if event.get('drawAt') and now >= datetime.fromisoformat(event['drawAt']):
            report['draw_page'] = official_page_status(report['official']['draw'])
        if now.date() >= date.fromisoformat(event['date']):
            report['results_page'] = official_page_status(report['official']['results'])
    if not event.get('reviewArticle'):
        report['open_source_status'] = 'article_not_configured'
        return report
    params = urlencode({'action': 'query', 'prop': 'revisions', 'rvprop': 'ids|timestamp',
                        'titles': event['reviewArticle'], 'redirects': 1, 'format': 'json', 'formatversion': 2})
    try:
        with urlopen(Request(f'{API}?{params}', headers=HEADERS), timeout=20) as response:
            payload = json.load(response)
        page = payload['query']['pages'][0]
        revisions = page.get('revisions', [])
        if revisions:
            revision = revisions[0]
            report['open_source'] = {
                'title': page['title'], 'revision': revision['revid'], 'updated_at': revision['timestamp'],
                'url': f"https://en.wikipedia.org/w/index.php?oldid={revision['revid']}",
            }
        else:
            report['open_source_status'] = 'revision_unavailable'
    except (OSError, ValueError, KeyError, IndexError) as error:
        report['open_source_error'] = str(error)
    return report


def main():
    now = datetime.now(timezone.utc)
    today = now.date()
    events = json.loads(ARCHIVE.read_text(encoding='utf-8'))
    tracked = [event for event in events if (event.get('reviewArticle') or
               (event.get('status') == 'upcoming' and event.get('organization') == 'IJF' and event.get('officialSource'))) and
              today - timedelta(days=14) <= date.fromisoformat(event['date']) <= today + timedelta(days=90)]
    with ThreadPoolExecutor(max_workers=4) as pool:
        report = list(pool.map(lambda event: event_report(event, now), tracked))
    print(json.dumps({'as_of': today.isoformat(), 'events': report}, indent=2, ensure_ascii=False))


if __name__ == '__main__':
    main()
