"""Compare Wikimedia RAF event revisions with the reviewed catalog."""
import argparse
import json
import re
import sys
import unicodedata
from datetime import date, timedelta
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import parse_qs, quote, urlencode, urlsplit
from urllib.request import Request, urlopen
from xml.etree import ElementTree

API = 'https://en.wikipedia.org/w/api.php'
USER_AGENT = 'CombatSportsAppCardReview/1.0 (https://github.com/Omarito696/combat-sports-app)'
CATALOG = Path(__file__).with_name('data') / 'additional-wrestling.json'


class BoutRows(HTMLParser):
    def __init__(self):
        super().__init__()
        self.rows = []
        self.results = []
        self.row = None
        self.cell = None

    def handle_starttag(self, tag, attrs):
        if tag == 'tr':
            self.row = []
        elif tag == 'td' and self.row is not None:
            self.cell = []

    def handle_data(self, data):
        if self.cell is not None:
            self.cell.append(data)

    def handle_endtag(self, tag):
        if tag == 'td' and self.cell is not None:
            self.row.append(''.join(self.cell).strip())
            self.cell = None
        elif tag == 'tr' and self.row is not None:
            for index, cell in enumerate(self.row[1:-1], start=1):
                marker = cell.casefold()
                if marker in {'vs', 'vs.', 'def', 'def.'}:
                    pair = self.row[index - 1], self.row[index + 1]
                    self.rows.append(pair)
                    if marker in {'def', 'def.'} and all(pair):
                        self.results.append(pair)
            self.row = self.cell = None


def pair_key(names):
    def key(name):
        name = re.sub(r'\[[^\]]*\]|\s*\([cC]\)$', '', name)
        ascii_name = unicodedata.normalize('NFKD', name.casefold())
        return ''.join(ch for ch in ascii_name if ch.isascii() and ch.isalnum())

    return tuple(sorted(map(key, names)))


def request(**params):
    req = Request(f'{API}?{urlencode(params)}', headers={'User-Agent': USER_AGENT})
    with urlopen(req, timeout=20) as response:
        payload = json.load(response)
    if 'error' in payload:
        raise ValueError(payload['error'].get('code', 'unknown API error'))
    return payload


def check(event):
    title = parse_qs(urlsplit(event['source']).query)['title'][0]
    page = request(action='parse', format='json', formatversion=2,
                   page=title, prop='text|revid', redirects=1)['parse']
    rows = BoutRows()
    rows.feed(page['text'])
    if not rows.rows:
        raise ValueError('No recognizable bouts on the current page')
    observed = {pair_key(pair): pair for pair in rows.rows if all(pair)}
    baseline = {pair_key((a['name'], b['name'])): (a['name'], b['name'])
                for _, a, b, *_ in event['bouts']}
    pending = {pair_key((a['name'], b['name'])) for _, a, b, _, _, winner, *_ in event['bouts']
               if winner is None}
    return {
        'event': event['name'],
        'revision': f"https://en.wikipedia.org/w/index.php?oldid={page['revid']}",
        'official_card': event.get('officialSource'),
        'reported_results_for_review': [{'winner': a, 'opponent': b, 'known_matchup': pair_key((a, b)) in pending}
                                        for a, b in rows.results],
        'possible_additions': [observed[key] for key in sorted(observed.keys() - baseline.keys())],
        'missing_from_page': [baseline[key] for key in sorted(baseline.keys() - observed.keys())],
    }


def channel_leads(events, channel_id='UCB0zHtqhvp2fuz0kJJlUpQw'):
    url = f'https://www.youtube.com/feeds/videos.xml?channel_id={channel_id}'
    with urlopen(Request(url, headers={'User-Agent': USER_AGENT}), timeout=20) as response:
        feed = ElementTree.parse(response)
    ns = {'atom': 'http://www.w3.org/2005/Atom'}
    leads = []
    cards = {event['title'].removeprefix('RAF_'): event['name'] for event in events}
    for entry in feed.findall('atom:entry', ns):
        title = entry.findtext('atom:title', default='', namespaces=ns)
        number = re.search(r'\bRAF[\s#-]*(\d+)\b', title, re.I)
        relevant = re.search(r'\b(matchup|press conference|interview|weigh.in|draws?|brackets?|lineups?|results?|scorebook|recap|highlights|takedowns?|penalt(?:y|ies)|cautions?|announcement|replac\w*)\b', title, re.I)
        link = entry.find('atom:link', ns)
        if not (number or relevant) or link is None:
            continue
        uri = link.get('href', '')
        if urlsplit(uri).scheme == 'https' and urlsplit(uri).hostname == 'www.youtube.com':
            event = cards.get(number[1], f'RAF {number[1]}') if number else None
            leads.append({'event': event, 'title': title, 'announcement_lead': uri, 'status': 'review',
                          'published': entry.findtext('atom:published', default='', namespaces=ns)})
    return leads


def discover_cards(known_events):
    known_numbers = [int(event['title'].removeprefix('RAF_')) for event in known_events
                     if re.fullmatch(r'RAF_\d+', event['title'])]
    if not known_numbers:
        return []
    first_unknown = max(known_numbers) + 1
    candidates = [f'RAF {number}' for number in range(first_unknown, first_unknown + 5)]
    pages = request(action='query', format='json', formatversion=2,
                    titles='|'.join(candidates))['query']['pages']
    return [{'event_lead': page['title'],
             'wikipedia': 'https://en.wikipedia.org/wiki/' + quote(page['title'].replace(' ', '_'))}
            for page in pages if not page.get('missing') and page.get('title') in candidates]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--as-of', type=date.fromisoformat, default=date.today())
    args = parser.parse_args()
    events = json.loads(CATALOG.read_text(encoding='utf-8'))
    first_day = args.as_of - timedelta(days=7)
    cards = [event for event in events if event['organization'] == 'RAF'
             and event['status'] == 'upcoming' and date.fromisoformat(event['date']) >= first_day]
    output = []
    for event in cards:
        try:
            output.append(check(event))
        except (OSError, ValueError, KeyError) as error:
            output.append({'event': event['name'], 'error': str(error)})
    try:
        output.extend(discover_cards(events))
    except (OSError, ValueError, KeyError) as error:
        output.append({'source': 'Wikipedia RAF event discovery', 'error': str(error)})
    if cards:
        try:
            output.extend(channel_leads(cards))
        except (OSError, ElementTree.ParseError) as error:
            output.append({'source': 'RAF YouTube channel', 'error': str(error)})
    print(json.dumps(output, indent=2, ensure_ascii=False))
    return int(any('error' in result for result in output))


if __name__ == '__main__':
    sys.exit(main())
