import os
import re
import requests
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

# In-memory cache for release notes
cache = {
    "data": None,
    "last_updated": None
}
CACHE_DURATION = timedelta(minutes=15)

def clean_html_for_text(html_content):
    """
    Cleans HTML content to produce a clean text snippet for tweeting.
    Removes HTML tags, resolves links, and formats nicely.
    """
    # Remove HTML tags but keep some spacing
    text = html_content
    # Replace link tags with text and url in parentheses
    text = re.sub(r'<a\s+(?:[^>]*?\s+)?href="([^"]*)"[^>]*>(.*?)</a>', r'\2 (\1)', text)
    # Replace common formatting tags
    text = re.sub(r'<code[^>]*>(.*?)</code>', r'`\1`', text)
    text = re.sub(r'<strong[^>]*>(.*?)</strong>', r'*\1*', text)
    # Replace list items with bullet points
    text = re.sub(r'<li[^>]*>', r'• ', text)
    text = re.sub(r'</li>', r'\n', text)
    # Remove all remaining HTML tags
    text = re.sub(r'<[^>]+>', '', text)
    # Decode HTML entities
    text = text.replace('&nbsp;', ' ').replace('&amp;', '&').replace('&lt;', '<').replace('&gt;', '>').replace('&quot;', '"').replace('&#39;', "'")
    # Clean up whitespace
    text = re.sub(r'\n\s*\n+', '\n\n', text)
    return text.strip()

def parse_release_notes(xml_data):
    """
    Parses the Atom XML feed of BigQuery release notes and splits
    each entry's content into separate updates based on <h3> headers.
    """
    try:
        root = ET.fromstring(xml_data)
    except Exception as e:
        print(f"XML Parsing Error: {e}")
        return []

    # Atom namespace
    ns = {'atom': 'http://www.w3.org/2005/Atom'}
    
    parsed_entries = []
    update_id_counter = 0

    for entry in root.findall('atom:entry', ns):
        # Entry level details
        title_elem = entry.find('atom:title', ns)
        date_str = title_elem.text if title_elem is not None else "Unknown Date"
        
        updated_elem = entry.find('atom:updated', ns)
        updated_iso = updated_elem.text if updated_elem is not None else ""
        
        link_elem = entry.find('atom:link', ns)
        entry_link = link_elem.get('href') if link_elem is not None else ""
        
        content_elem = entry.find('atom:content', ns)
        content_html = content_elem.text if content_elem is not None else ""
        
        # Split entry content into sub-updates using <h3> headers
        # e.g., <h3>Feature</h3><p>...</p> <h3>Issue</h3><p>...</p>
        pattern = re.compile(r'<h3>(.*?)</h3>(.*?)(?=<h3>|$)', re.DOTALL | re.IGNORECASE)
        matches = pattern.findall(content_html)
        
        if not matches:
            # Fallback if there are no <h3> splitters
            clean_content = content_html.strip()
            if clean_content:
                text_snippet = clean_html_for_text(clean_content)
                parsed_entries.append({
                    "id": f"bq-note-{update_id_counter}",
                    "date": date_str,
                    "updated_iso": updated_iso,
                    "type": "General",
                    "content_html": clean_content,
                    "content_text": text_snippet,
                    "link": entry_link
                })
                update_id_counter += 1
        else:
            for match_type, match_content in matches:
                clean_content = match_content.strip()
                text_snippet = clean_html_for_text(clean_content)
                
                # Check for specific hash link inside the entry
                # e.g. https://docs.cloud.google.com/bigquery/docs/release-notes#June_17_2026
                # We can append the type to make it link to the category or keep the original
                specific_link = entry_link
                
                parsed_entries.append({
                    "id": f"bq-note-{update_id_counter}",
                    "date": date_str,
                    "updated_iso": updated_iso,
                    "type": match_type.strip(),
                    "content_html": clean_content,
                    "content_text": text_snippet,
                    "link": specific_link
                })
                update_id_counter += 1

    return parsed_entries

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/release-notes')
def get_release_notes():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    now = datetime.now()
    
    # Return from cache if valid
    if not force_refresh and cache["data"] and cache["last_updated"] and (now - cache["last_updated"] < CACHE_DURATION):
        return jsonify({
            "status": "success",
            "source": "cache",
            "last_updated": cache["last_updated"].isoformat(),
            "notes": cache["data"]
        })
        
    try:
        # Fetch the feed
        headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
        }
        response = requests.get(FEED_URL, headers=headers, timeout=15)
        response.raise_for_status()
        
        # Parse XML
        notes = parse_release_notes(response.text)
        
        # Update Cache
        cache["data"] = notes
        cache["last_updated"] = now
        
        return jsonify({
            "status": "success",
            "source": "live",
            "last_updated": now.isoformat(),
            "notes": notes
        })
    except Exception as e:
        # If live fetch fails, fallback to cache if available
        if cache["data"]:
            return jsonify({
                "status": "fallback",
                "message": f"Could not update feed: {str(e)}. Displaying cached data.",
                "last_updated": cache["last_updated"].isoformat(),
                "notes": cache["data"]
            })
        else:
            return jsonify({
                "status": "error",
                "message": f"Failed to fetch release notes: {str(e)}",
                "notes": []
            }), 500

if __name__ == '__main__':
    # Binding to localhost port 5000 by default
    app.run(debug=True, port=5000)
