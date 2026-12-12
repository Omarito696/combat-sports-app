"""Collect wrestling source links and corroborated RAF results."""
import argparse
import importlib.util
import json
import re
from datetime import date, timedelta
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from xml.etree.ElementTree import ParseError
from urllib.request import Request, urlopen

from bs4 import BeautifulSoup

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('raf_review', HERE / 'check-wrestling-cards.py')
raf = importlib.util.module_from_spec(spec)
spec.loader.exec_module(raf)

SOURCES = {
    'Iowa': ('https://hawkeyesports.com/sports/wrestling/schedule', 'team'),
    'Northern Iowa': ('https://unipanthers.com/sports/wrestling/schedule', 'team'),
    'USA Wrestling Pan-Am event hub': ('https://www.themat.com/2026-senior-pan-american-championships', 'linkhub'),
    'Iowa wrestling news': ('https://hawkeyesports.com/sports/wrestling/news', 'team'),
    'Penn State': ('https://gopsusports.com/sports/wrestling/schedule', 'team'),
    'Iowa State': ('https://cyclones.com/sports/wrestling/schedule', 'team'),
    'Oklahoma State': ('https://okstate.com/sports/wrestling/schedule', 'team'),
    'Nebraska': ('https://huskers.com/sports/wrestling/schedule', 'team'),
    'Virginia Tech': ('https://hokiesports.com/sports/wrestling/schedule', 'team'),
    'Iowa women': ('https://hawkeyesports.com/sports/womens-wrestling/schedule', 'team'),
    'USA Wrestling regional and national calendar': ('https://usawrestlingevents.com/national_regional', 'calendar'),
    'USA Wrestling': ('https://www.themat.com/', 'national'),
    'UWW calendar': ('https://uww.org/events', 'continental'),
    'USA Wrestling event links': ('https://linktr.ee/usawrestling', 'linkhub'),
    'InterMat news': ('https://intermatwrestle.com/', 'independent'),
    'RAF official cards': ('https://www.realamericanfreestyle.com/', 'raf'),
}
SOCIAL_CHANNELS = {
    'RAF': ('UCB0zHtqhvp2fuz0kJJlUpQw', 'official'),
    'United World Wrestling': ('UCi8PYovluicFUUD_YxJIcMA', 'official'),
    'USA Wrestling': ('UCXmtjT8iO5BaMDvKOxcvgWw', 'official'),
    'FloWrestling': ('UC0OFPvrlWV-FiAVIYjBHkQg', 'independent'),
}
LINKHUB_HOSTS = {'www.themat.com', 'usawrestlingevents.com', 'uww.org', 'arena.uww.org',
                 'www.flowrestling.org', 'www.trackwrestling.com', 'www.youtube.com'}
METHODS = {
    'decision': 'Victory by decision', 'technical fall': 'Victory by technical superiority',
    'fall': 'Victory by fall', 'injury default': 'Victory by injury default',
}
LABELS = {
    'DEC': 'decision', 'TF': 'technical fall', 'FALL': 'fall', 'PIN': 'fall',
    'INJ': 'injury default', 'INJURY DEFAULT': 'injury default',
}
LEADS = {
    'lineup_or_notes': r'\b(probable|lineup|match notes|notebook|game notes|preview|notes)\b',
    'possible_replacement': r'\b(replac\w*|withdraw\w*|scratch\w*|ruled out|steps in)\b',
    'result_or_scorebook': r'\b(recap|results?|box score|match book|matchbook|play.by.play|scorecard|final book|results book|takedowns?|riding time|penalt(?:y|ies)|cautions?|scoring summary)\b',
    'media': r'\b(press conference|interview|transcript|weigh.in|podcast)\b',
    'draw_or_event': r'\b(draw|brackets?|championships?|trials|open|invitational|matchups?)\b',
}


def fetch(url):
    with urlopen(Request(url, headers={'User-Agent': raf.USER_AGENT}), timeout=18) as response:
        body = response.read(12_000_001)
        if len(body) > 12_000_000:
            raise ValueError('Page exceeded read limit')
        return BeautifulSoup(body, 'html.parser')


def uww_calendar_links(page):
    # The event cards are client-rendered, but their public Schema.org listing
    # is embedded in the page's server-rendered response.
    metadata = list(page.select('script[type="application/ld+json"]'))
    for script in page.find_all('script'):
        text = script.get_text()
        prefix = 'self.__next_f.push('
        if not text.startswith(prefix) or 'SportsEvent' not in text:
            continue
        try:
            frame, _ = json.JSONDecoder().raw_decode(text[len(prefix):])
        except ValueError:
            continue
        if isinstance(frame, list) and len(frame) > 1 and isinstance(frame[1], str):
            metadata.extend(BeautifulSoup(frame[1], 'html.parser').select('script[type="application/ld+json"]'))
    events = {}
    for script in metadata:
        try:
            data = json.loads(script.get_text())
        except ValueError:
            continue
        if not isinstance(data, dict):
            continue
        for listing in data.get('@graph', [data]):
            if not isinstance(listing, dict) or listing.get('@type') != 'ItemList':
                continue
            for row in listing.get('itemListElement', []):
                event = row.get('item', {}) if isinstance(row, dict) else {}
                if not isinstance(event, dict) or event.get('@type') != 'SportsEvent':
                    continue
                url = event.get('url', '')
                title = event.get('name')
                start = event.get('startDate', '')
                if not all(isinstance(value, str) for value in (url, title, start)) or not re.fullmatch(
                        r'https://uww\.org/events/[a-z0-9-]+', url):
                    continue
                try:
                    day = date.fromisoformat(start[:10])
                except ValueError:
                    continue
                events[url] = {'url': url, 'title': title, 'date': day.isoformat(),
                               'signals': ['organizer_calendar'], 'status': 'review'}
    return sorted(events.values(), key=lambda event: (event['date'], event['url']))


def links(page, base, scope):
    origin = urlsplit(base).hostname
    output = {}
    for link in page.select('a[href]'):
        URL = urljoin(base, link['href']).split('#')[0]
        target = urlsplit(URL)
        if target.scheme != 'https' or (target.hostname != origin and
                scope != 'team' and not (scope in ('linkhub', 'continental_event') and target.hostname in LINKHUB_HOSTS | {'cdn.uww.org'})):
            continue
        if scope == 'independent' and not target.path.startswith(('/articles/', '/articles.html/')):
            continue
        if scope == 'continental_event' and URL == base:
            continue
        title = (' '.join(link.stripped_strings) or link.get('aria-label', ''))[:180]
        types = [kind for kind, pattern in LEADS.items() if re.search(pattern, title, re.I)]
        if scope == 'raf' and re.fullmatch(r'/events/raf[0-9]+', target.path):
            types.append('official_card')
        if not types:
            continue
        if scope == 'team' and target.hostname != origin and not (
            'result_or_scorebook' in types or 'lineup_or_notes' in types or 'media' in types
        ):
            continue
        if scope == 'national' and not target.path.startswith('/news/'):
            continue
        if scope == 'continental' and not target.path.startswith('/events/'):
            continue
        if URL not in output:
            output[URL] = {'title': title, 'url': URL, 'signals': types, 'status': 'review'}
    return list(output.values())[:60]


def wikimedia_results(page):
    results = {}
    for table in page.select('table.wikitable, table.toccolours'):
        if not re.search(r'Weight class.*Method', ' '.join(table.stripped_strings), re.I):
            continue
        for row in table.select('tr'):
            cells = [' '.join(c.stripped_strings) for c in row.find_all(['td', 'th'], recursive=False)]
            if len(cells) != 8 or cells[2] not in ('def.', 'def'):
                continue
            result = re.fullmatch(r'(.+?)(?: \((\d+)[–-](\d+)\))?', cells[4])
            if not result or result[1].lower() not in METHODS:
                continue
            pair = raf.pair_key((cells[1], cells[3]))
            record = {'winner': cells[1], 'method': result[1].lower(),
                      'score': [int(result[2]), int(result[3])] if result[2] else None,
                      'period': int(cells[5]) if cells[5].isdigit() else None,
                      'clock': cells[6] if re.fullmatch(r'\d:[0-5]\d', cells[6]) else None}
            results[pair] = record if pair not in results else None
    return results


def raf_official(page):
    results = {}
    for card in page.select('.w-dyn-item:has(.div-block-459.no-bottom)'):
        names = [a.get_text(' ', strip=True) for a in card.select('.div-block-459.no-bottom a[href*="/athlete"]')]
        if len(names) != 2:
            continue
        sides = [x.get_text(strip=True) for x in card.select('.text-block-93')]
        metrics, flags = {}, set()
        for cell in card.select('.div-block-459:not(._2) .div-block-464.center'):
            label = cell.get_text(' ', strip=True).lower()
            values = [t for t in cell.parent.stripped_strings if re.fullmatch(r'\d+', t)]
            if len(values) == 2 and label in {'total', 'takedowns', 'round 1', 'round 2', 'round 3'}:
                metrics[label] = list(map(int, values))
            flags.update(t.upper() for t in cell.parent.stripped_strings if t.upper() in LABELS)
        pair = raf.pair_key(names)
        result = {'athletes': names, 'metrics': metrics, 'status': sides, 'methods': sorted(flags)}
        results[pair] = result if pair not in results else None
    return results


def matching_rows(event, wiki, official):
    updates, review = [], []
    for bout in event['bouts']:
        if bout[5] is not None:
            continue
        names = [p['name'] for p in bout[1:3]]
        pair = raf.pair_key(names)
        candidate, organizer = wiki.get(pair), official.get(pair)
        if not candidate and not organizer:
            continue
        if not organizer or sorted(organizer['status']) != ['LOSS', 'WIN']:
            if candidate:
                review.append({'athletes': names, 'evidence': 'unconfirmed_result', 'reported': candidate})
            continue
        winner = organizer['athletes'][organizer['status'].index('WIN')]
        orientation = [names.index(n) if n in names else
                       next(i for i, own in enumerate(names) if raf.pair_key([own]) == raf.pair_key([n]))
                       for n in organizer['athletes']]
        totals = organizer['metrics'].get('total')
        period_numbers = [i for i in (1, 2, 3) if f'round {i}' in organizer['metrics']]
        periods = [organizer['metrics'][f'round {i}'] for i in period_numbers]
        if period_numbers != list(range(1, len(periods) + 1)):
            periods = []
        if periods and (not totals or [sum(points) for points in zip(*periods)] != totals):
            periods = []
        review.append({'athletes': organizer['athletes'], 'evidence': 'official_result',
                       'winner': winner, 'totals': totals, 'period_scores': periods,
                       'takedowns': organizer['metrics'].get('takedowns'), 'reported': candidate})
        if not candidate or not totals or not candidate['score']:
            continue
        win_side = organizer['status'].index('WIN')
        if raf.pair_key([winner]) != raf.pair_key([candidate['winner']]) or candidate['score'] != [
            totals[win_side], totals[1-win_side]
        ]:
            continue
        if candidate['method'] not in {'decision', *(LABELS[flag] for flag in organizer['methods'])}:
            continue
        if candidate['method'] == 'decision' and organizer['methods'] and organizer['methods'] != ['DEC']:
            continue
        updated = list(bout)
        updated[3], updated[4] = (totals[orientation.index(i)] for i in (0, 1))
        updated[5] = orientation[win_side]
        updated[6] = METHODS[candidate['method']]
        # Clock and finish period require separate confirmation.
        cumulative = [0, 0]
        checkpoints = []
        for number, points in enumerate(periods, 1):
            cumulative = [cumulative[i] + points[orientation.index(i)] for i in (0, 1)]
            checkpoints.append([number, *cumulative])
        if checkpoints:
            takedowns = organizer['metrics'].get('takedowns')
            updated.extend([None] * (12 - len(updated)))
            updated[11] = {'source': event['officialSource'], 'period_end_scores': checkpoints}
            if takedowns is not None:
                updated[11]['takedowns'] = [takedowns[orientation.index(i)] for i in (0, 1)]
        updates.append(updated)
    return updates, review


NCAA_ROW = re.compile(
    r'^(1[2-9]\d|285)\s*\|\s*(?:#\d+ )?(.+?) \(([A-Z]{2,8})\) '
    r'(dec\.?|maj(?:or)?\.? dec\.?|tech fall|fall|pins?) (?:over )?(?:#?\d+ )?(.+?) \(([A-Z]{2,8})\)'
    r'\s*([^|]*)', re.I,
)

IOWA_ROW = re.compile(
    r'^(1[2-9]\d|285)\s*[–—-]\s*(?:#\d+ )?(.+?) \(([A-Z]{1,8})\) '
    r'(dec\.|maj(?:or)?\.? dec\.|tech\.? fall|fall) (?:#\d+ )?(.+?) \(([A-Z]{1,8})\)'
    r'\s*,\s*(.+)$', re.I,
)
IOWA_ROW_START = re.compile(r'(?<!\S)(?:1[2-9]\d|285)\s*[–—-]\s+')


UNI_ROW = re.compile(
    r'^(1[2-9]\d|285|HWT)\s*\|\s*(?:#[\d/NR]+ )?(.+?) \(([A-Z]{1,8})\) '
    r'(dec\.|maj(?:or)?\.? dec\.|tech\.? falls?|fall) (?:over )?(?:#[\d/NR]+ )?(.+?) \(([A-Z]{1,8})\)'
    r'\s*,?\s*(.+)$', re.I,
)

def ncaa_results(page, host=None):
    output = []
    for line in page.select('li' if host == 'unipanthers.com' else 'p'):
        if host == 'hawkeyesports.com':
            article_line = line.get_text(' ', strip=True)
            offsets = [m.start() for m in IOWA_ROW_START.finditer(article_line)] + [len(article_line)]
            texts = [article_line[a:b].strip() for a, b in zip(offsets, offsets[1:])]
            pattern = IOWA_ROW
        elif host == 'unipanthers.com':
            texts = [line.get_text(' ', strip=True)]
            pattern = UNI_ROW
        else:
            texts = line.stripped_strings
            pattern = NCAA_ROW
        for text in texts:
            match = pattern.match(text)
            if not match:
                continue
            weight, winner, team, method, opponent, other_team, raw_stats = match.groups()
            score = re.search(r'\b(\d+)\s*[–-]\s*(\d+)\b', raw_stats)
            clock = re.search(r'\b\d{1,2}:[0-5]\d\b', raw_stats)
            output.append({'weight_lb': 285 if weight.upper() == 'HWT' else int(weight), 'winner': winner, 'winner_team': team,
                           'opponent': opponent, 'opponent_team': other_team, 'method': method,
                           'score': list(map(int, score.groups())) if score else None,
                           'recorded_time': clock[0] if clock else None})
    return output


def iowa_probable_lineups(page):
    lineups = []
    for table in page.select('table'):
        heading = table.find_previous(string=lambda text: text and 'probable lineup' in text.casefold())
        if not heading:
            continue
        rows = [[cell.get_text(' ', strip=True) for cell in row.find_all(['th', 'td'], recursive=False)]
                for row in table.select('tr')]
        if not rows or 'Name' not in rows[0] or 'Wt' not in rows[0]:
            continue
        name_index = rows[0].index('Name')
        weight_index = rows[0].index('Wt')
        athletes = [{'weight_lb': int(row[weight_index]), 'athlete': row[name_index]}
                    for row in rows[1:] if len(row) > max(name_index, weight_index) and
                    re.fullmatch(r'1[2-9]\d|285', row[weight_index]) and row[name_index]]
        if athletes:
            lineups.append({'heading': heading.strip()[:180], 'status': 'probable', 'athletes': athletes})
    return lineups


def ncaa_disagreements(sources, events):
    historical = {}
    for event in events:
        if event['organization'] != 'NCAA':
            continue
        for row in event['bouts']:
            if len(row) > 7 and row[5] in (0, 1):
                historical.setdefault((event['date'], row[7]), []).append(row)
    conflicts = []
    for source in sources:
        for lead in source.get('links', []):
            match = re.match(r'/news/(\d{4})/(\d{1,2})/(\d{1,2})/', urlsplit(lead['url']).path)
            if not match:
                continue
            try:
                day = date(*map(int, match.groups())).isoformat()
            except ValueError:
                continue
            for row in lead.get('bout_results_for_review', []):
                weight = f"{row['weight_lb']} lb"
                pair = set(raf.pair_key((row['winner'], row['opponent'])))
                candidates = [bout for bout in historical.get((day, weight), [])
                              if set(raf.pair_key((bout[1]['name'], bout[2]['name']))) & pair]
                if len(candidates) != 1:
                    continue
                bout = candidates[0]
                winner, loser = (bout[1], bout[2]) if bout[5] == 0 else (bout[2], bout[1])
                scores = [bout[3 + bout[5]], bout[4 - bout[5]]]
                different_pair_or_winner = (raf.pair_key([winner['name']]) != raf.pair_key([row['winner']]) or
                                            raf.pair_key([loser['name']]) != raf.pair_key([row['opponent']]))
                if different_pair_or_winner or (row['score'] and all(isinstance(n, int) for n in scores)
                                                and row['score'] != scores):
                    conflicts.append({'date': day, 'weight': weight, 'source': lead['url'], 'status': 'review',
                                      'catalog': {'winner': winner['name'], 'opponent': loser['name'], 'score': scores},
                                      'reported': row})
    return conflicts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--as-of', type=date.fromisoformat, default=date.today())
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--delta', type=Path, required=True)
    parser.add_argument('--raf-results-only', action='store_true')
    args = parser.parse_args()
    events = json.loads(raf.CATALOG.read_text())
    report = {'as_of': str(args.as_of), 'sources': [], 'raf': [], 'media': []}
    delta = []
    sources = {}
    if not args.raf_results_only:
        sources.update(SOURCES)
        for event in events:
            url = event.get('officialSource', '')
            if (url.startswith('https://uww.org/events/') and event.get('status') == 'upcoming' and
                    args.as_of - timedelta(days=7) <= date.fromisoformat(event['date'])
                    <= args.as_of + timedelta(days=21)):
                sources.setdefault(event['name'], (url, 'continental_event'))
    queue = list(sources.items())
    for name, (url, scope) in queue:
        try:
            page = fetch(url)
            found = links(page, url, scope)
            if scope == 'continental':
                found = uww_calendar_links(page) or found
                near = [lead for lead in found if lead.get('date') and
                        args.as_of - timedelta(days=7) <= date.fromisoformat(lead['date'])
                        <= args.as_of + timedelta(days=21)]
                for lead in [lead for lead in near if lead['url'] not in {value[0] for value in sources.values()}][:8]:
                    queue.append((f"{lead['title']} ({lead['date']})", (lead['url'], 'continental_event')))
            origin = 'independent' if scope == 'independent' else 'official'
            report['sources'].append({'name': name, 'url': url, 'source_kind': origin,
                                      'status': 'review' if found else 'no_links_found', 'links': found})
            if scope == 'team':
                recaps = [lead for lead in found if 'result_or_scorebook' in lead['signals']
                          and urlsplit(lead['url']).hostname == urlsplit(url).hostname
                          and urlsplit(lead['url']).path.startswith('/news/')]
                for lead in (recaps[-3:] if name == 'Northern Iowa' else recaps[:3]):
                    try:
                        lead['bout_results_for_review'] = ncaa_results(fetch(lead['url']), urlsplit(url).hostname)
                    except (OSError, ValueError) as error:
                        lead['error'] = str(error)
                if urlsplit(url).hostname == 'hawkeyesports.com':
                    notes = [lead for lead in found if 'lineup_or_notes' in lead['signals'] and
                             urlsplit(lead['url']).hostname == 'hawkeyesports.com' and
                             urlsplit(lead['url']).path.startswith('/news/')]
                    for lead in notes[:3]:
                        try:
                            lead['probable_lineups'] = iowa_probable_lineups(fetch(lead['url']))
                        except (OSError, ValueError) as error:
                            lead['error'] = str(error)
        except (OSError, ValueError) as error:
            report['sources'].append({'name': name, 'url': url, 'error': str(error)})
    cards = [e for e in events if e['organization'] == 'RAF' and e.get('status') == 'upcoming'
             and args.as_of - timedelta(days=7) <= date.fromisoformat(e['date'])
             <= args.as_of + timedelta(days=90)]
    if not args.raf_results_only:
        collect_announcement_leads(report, cards, events)
        report['ncaa_disagreements'] = ncaa_disagreements(report['sources'], events)
    for event in cards:
        if args.raf_results_only and date.fromisoformat(event['date']) > args.as_of:
            continue
        collect_raf_card(report, delta, event, args.as_of)
    args.output.write_text(json.dumps(report, indent=2, ensure_ascii=False) + '\n')
    args.delta.write_text(json.dumps(delta, ensure_ascii=False) + '\n')
    print(f"Checked {len(report['sources'])} indexes and {len(report['raf'])} RAF cards. "
          f"{sum(len(e['bouts']) for e in delta)} corroborated result(s).")


def collect_announcement_leads(report, cards, events):
    report['media_sources'] = []
    for name, (channel, source_kind) in SOCIAL_CHANNELS.items():
        summary = {'name': name, 'source_kind': source_kind,
                   'url': f'https://www.youtube.com/channel/{channel}'}
        report['media_sources'].append(summary)
        try:
            leads = raf.channel_leads(cards, channel)
            report['media'].extend({**lead, 'source': name, 'source_kind': source_kind} for lead in leads)
            summary['lead_count'] = len(leads)
        except (OSError, ValueError, ParseError) as error:
            summary['error'] = str(error)
    try:
        report['wikimedia_event_leads'] = raf.discover_cards([e for e in events if e['organization'] == 'RAF'])
    except (OSError, ValueError, KeyError) as error:
        report['wikimedia_event_error'] = str(error)


def collect_raf_card(report, delta, event, as_of):
    card = {'name': event['name'], 'official': event.get('officialSource')}
    report['raf'].append(card)
    try:
        if not event.get('officialSource'):
            raise ValueError('No official card URL in the catalog')
        official = raf_official(fetch(event['officialSource']))
        if not official:
            raise ValueError('Official card did not expose recognizable matchup rows')
        baseline = {raf.pair_key((a['name'], b['name'])): [a['name'], b['name']]
                    for _, a, b, *_ in event['bouts']}
        card['possible_additions'] = [value['athletes'] for key, value in official.items()
                                      if key not in baseline and value]
        card['missing_from_official_card'] = [names for key, names in baseline.items() if key not in official]
        if date.fromisoformat(event['date']) > as_of:
            return
        page = raf.request(action='parse', format='json', formatversion=2,
                           page=event['title'], prop='text|revid', redirects=1)['parse']
        revision = f"https://en.wikipedia.org/w/index.php?oldid={int(page['revid'])}"
        card['revision'] = revision
        updates, card['results_for_review'] = matching_rows(
            event, wikimedia_results(BeautifulSoup(page['text'], 'html.parser')), official)
        if updates:
            delta.append({**event, 'source': revision, 'bouts': updates})
    except (OSError, ValueError, KeyError) as error:
        card['error'] = str(error)


if __name__ == '__main__':
    main()
