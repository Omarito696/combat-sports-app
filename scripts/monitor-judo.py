"""Check open judo event revisions and report official references for review."""
import json
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

ARCHIVE = Path(__file__).with_name('data') / 'judo.json'
API = 'https://en.wikipedia.org/w/api.php'
HEADERS = {'User-Agent': 'CombatSportsCatalog/1.0 (Judo source review; https://github.com/Omarito696/combat-sports-app)'}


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
    report = [event_report(event, now) for event in events if (event.get('reviewArticle') or
               (event.get('status') == 'upcoming' and event.get('organization') == 'IJF' and event.get('officialSource'))) and
              today - timedelta(days=14) <= date.fromisoformat(event['date']) <= today + timedelta(days=90)]
    print(json.dumps({'as_of': today.isoformat(), 'events': report}, indent=2, ensure_ascii=False))


if __name__ == '__main__':
    main()
