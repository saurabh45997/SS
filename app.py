import time
import logging
import xml.etree.ElementTree as ET
import requests
from flask import Flask, render_template, jsonify, request

# Setup logging
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')

app = Flask(__name__)

# Cache configuration
FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
CACHE_EXPIRY_SECONDS = 300  # 5 minutes
feed_cache = {
    "data": None,
    "last_fetched": 0
}

def parse_xml_feed(xml_content):
    """
    Parses the Atom feed XML content and returns a list of release note entries.
    """
    try:
        root = ET.fromstring(xml_content)
        ns = {'atom': 'http://www.w3.org/2005/Atom'}
        
        entries = []
        for entry in root.findall('atom:entry', ns):
            title = entry.find('atom:title', ns)
            title_text = title.text.strip() if title is not None and title.text else "Release Note"
            
            id_elem = entry.find('atom:id', ns)
            id_text = id_elem.text.strip() if id_elem is not None and id_elem.text else ""
            
            updated_elem = entry.find('atom:updated', ns)
            updated_text = updated_elem.text.strip() if updated_elem is not None and updated_elem.text else ""
            
            link_elem = entry.find('atom:link[@rel="alternate"]', ns)
            if link_elem is None:
                link_elem = entry.find('atom:link', ns)
            link_href = link_elem.attrib.get('href', '') if link_elem is not None else ""
            
            content_elem = entry.find('atom:content', ns)
            content_html = content_elem.text.strip() if content_elem is not None and content_elem.text else ""
            
            entries.append({
                'id': id_text,
                'title': title_text, # Usually the date, e.g., "June 17, 2026"
                'updated': updated_text,
                'link': link_href,
                'content': content_html
            })
            
        return entries
    except Exception as e:
        logging.error(f"Error parsing XML feed: {e}")
        raise ValueError("Failed to parse feed XML.")

def get_release_notes(force_refresh=False):
    """
    Gets release notes from cache or fetches them from the feed URL if expired or forced.
    """
    now = time.time()
    
    if not force_refresh and feed_cache["data"] is not None and (now - feed_cache["last_fetched"]) < CACHE_EXPIRY_SECONDS:
        logging.info("Returning cached release notes feed.")
        return feed_cache["data"], False  # Data, is_fresh=False
        
    logging.info(f"Fetching release notes feed from {FEED_URL} (force_refresh={force_refresh}).")
    try:
        response = requests.get(FEED_URL, timeout=15)
        response.raise_for_status()
        
        parsed_entries = parse_xml_feed(response.content)
        
        # Update cache
        feed_cache["data"] = parsed_entries
        feed_cache["last_fetched"] = now
        
        return parsed_entries, True  # Data, is_fresh=True
    except Exception as e:
        logging.error(f"Failed to fetch release notes: {e}")
        # Return stale cache if available, else raise
        if feed_cache["data"] is not None:
            logging.warning("Fetch failed. Returning stale cache.")
            return feed_cache["data"], False
        raise

@app.route('/')
def index():
    """
    Serves the main application interface.
    """
    return render_template('index.html')

@app.route('/api/release-notes', methods=['GET'])
def api_release_notes():
    """
    API endpoint that returns the parsed release notes in JSON format.
    Accepts an optional '?refresh=true' query parameter.
    """
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    try:
        data, is_fresh = get_release_notes(force_refresh)
        return jsonify({
            'success': True,
            'is_fresh': is_fresh,
            'last_fetched': feed_cache["last_fetched"],
            'entries': data
        })
    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

if __name__ == '__main__':
    # Start the Flask development server
    logging.info("Starting BigQuery Release Notes App on http://127.0.0.1:5000")
    app.run(host='127.0.0.1', port=5000, debug=True)
