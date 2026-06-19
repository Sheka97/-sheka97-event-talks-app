// App State
let allNotes = [];
let filteredNotes = [];
let selectedNote = null;
let currentPreset = 'summary'; // 'summary', 'quote', 'emoji'
const TWEET_LIMIT = 280;

// DOM Elements
const refreshBtn = document.getElementById('refresh-btn');
const searchInput = document.getElementById('search-input');
const filterTagsContainer = document.getElementById('filter-tags');
const feedLoader = document.getElementById('feed-loader');
const emptyState = document.getElementById('empty-state');
const notesFeed = document.getElementById('notes-feed');
const lastUpdatedText = document.getElementById('last-updated-text');

// Stats Elements
const statTotal = document.getElementById('stat-total');
const statFeatures = document.getElementById('stat-features');
const statBreaking = document.getElementById('stat-breaking');
const statAnnouncements = document.getElementById('stat-announcements');
const statIssues = document.getElementById('stat-issues');

// Composer Elements
const composerPlaceholder = document.getElementById('composer-placeholder');
const composerActive = document.getElementById('composer-active');
const composerTypeBadge = document.getElementById('composer-type-badge');
const composerDateText = document.getElementById('composer-date-text');
const composerHtmlPreview = document.getElementById('composer-html-preview');
const tweetTextarea = document.getElementById('tweet-textarea');
const charProgress = document.getElementById('char-progress');
const charCountText = document.getElementById('char-count-text');
const tweetBtn = document.getElementById('tweet-btn');

// Preset Buttons
const presetSummary = document.getElementById('preset-summary');
const presetQuote = document.getElementById('preset-quote');
const presetEmoji = document.getElementById('preset-emoji');

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    fetchReleaseNotes();
    setupEventListeners();
});

// Event Listeners
function setupEventListeners() {
    // Refresh Button
    refreshBtn.addEventListener('click', () => {
        fetchReleaseNotes(true);
    });

    // Search Input (Debounced a bit)
    let searchTimeout;
    searchInput.addEventListener('input', () => {
        clearTimeout(searchTimeout);
        searchTimeout = setTimeout(applyFilters, 250);
    });

    // Filter Tags
    filterTagsContainer.addEventListener('click', (e) => {
        if (e.target.classList.contains('filter-tag')) {
            document.querySelectorAll('.filter-tag').forEach(tag => tag.classList.remove('active'));
            e.target.classList.add('active');
            applyFilters();
        }
    });

    // Preset Selection
    presetSummary.addEventListener('click', () => setPreset('summary'));
    presetQuote.addEventListener('click', () => setPreset('quote'));
    presetEmoji.addEventListener('click', () => setPreset('emoji'));

    // Textarea typing check
    tweetTextarea.addEventListener('input', updateCharCounter);

    // Tweet Send
    tweetBtn.addEventListener('click', launchTweet);
}

// Fetch Release Notes from API
async function fetchReleaseNotes(force = false) {
    toggleLoading(true);
    
    // Animate spinner
    const spinnerIcon = refreshBtn.querySelector('.refresh-spinner');
    if (spinnerIcon) spinnerIcon.classList.add('spinning');
    
    try {
        const url = `/api/release-notes${force ? '?refresh=true' : ''}`;
        const response = await fetch(url);
        if (!response.ok) throw new Error('API request failed');
        
        const data = await response.json();
        allNotes = data.notes || [];
        
        // Update stats dashboard
        updateStatsDashboard();
        
        // Render feed
        applyFilters();
        
        // Update Last Updated Timestamp
        if (data.last_updated) {
            const time = new Date(data.last_updated);
            lastUpdatedText.textContent = `Last updated: ${time.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}`;
        }
    } catch (error) {
        console.error('Error loading release notes:', error);
        alert('Could not update feed: ' + error.message);
    } finally {
        toggleLoading(false);
        if (spinnerIcon) spinnerIcon.classList.remove('spinning');
    }
}

// Stats counter update
function updateStatsDashboard() {
    statTotal.textContent = allNotes.length;
    
    const counts = {
        Feature: 0,
        Breaking: 0,
        Announcement: 0,
        Issue: 0,
        Change: 0
    };
    
    allNotes.forEach(note => {
        const type = note.type;
        if (counts.hasOwnProperty(type)) {
            counts[type]++;
        } else if (type.toLowerCase().includes('breaking')) {
            counts.Breaking++;
        } else if (type.toLowerCase().includes('feature')) {
            counts.Feature++;
        } else if (type.toLowerCase().includes('announcement')) {
            counts.Announcement++;
        } else {
            counts.Issue++; // changes, issues, general grouped together in UI stat items
        }
    });
    
    statFeatures.textContent = counts.Feature;
    statBreaking.textContent = counts.Breaking;
    statAnnouncements.textContent = counts.Announcement;
    statIssues.textContent = counts.Issue + counts.Change;
}

// Toggle loading state
function toggleLoading(isLoading) {
    if (isLoading) {
        feedLoader.classList.remove('hidden');
        notesFeed.classList.add('hidden');
        emptyState.classList.add('hidden');
    } else {
        feedLoader.classList.add('hidden');
        notesFeed.classList.remove('hidden');
    }
}

// Filter and Search logic
function applyFilters() {
    const searchTerm = searchInput.value.toLowerCase().trim();
    const activeTagElem = document.querySelector('.filter-tag.active');
    const activeType = activeTagElem ? activeTagElem.getAttribute('data-type') : 'all';
    
    filteredNotes = allNotes.filter(note => {
        // Tag filter matches
        const matchesTag = activeType === 'all' || 
            note.type.toLowerCase() === activeType.toLowerCase() ||
            (activeType === 'Issue' && (note.type.toLowerCase().includes('issue') || note.type.toLowerCase().includes('breaking'))) ||
            (activeType === 'Change' && note.type.toLowerCase().includes('change'));
            
        // Search term matches
        const matchesSearch = !searchTerm || 
            note.type.toLowerCase().includes(searchTerm) ||
            note.date.toLowerCase().includes(searchTerm) ||
            note.content_text.toLowerCase().includes(searchTerm);
            
        return matchesTag && matchesSearch;
    });
    
    renderFeed();
}

// Render feed notes
function renderFeed() {
    notesFeed.innerHTML = '';
    
    if (filteredNotes.length === 0) {
        emptyState.classList.remove('hidden');
        return;
    }
    
    emptyState.classList.add('hidden');
    
    filteredNotes.forEach(note => {
        const card = document.createElement('article');
        card.className = 'card note-card';
        card.setAttribute('data-id', note.id);
        card.setAttribute('data-type', note.type.toLowerCase());
        
        if (selectedNote && selectedNote.id === note.id) {
            card.classList.add('selected');
        }
        
        card.innerHTML = `
            <div class="note-header">
                <span class="note-badge">${note.type}</span>
                <div class="note-meta">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                        <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                        <line x1="16" y1="2" x2="16" y2="6"></line>
                        <line x1="8" y1="2" x2="8" y2="6"></line>
                        <line x1="3" y1="10" x2="21" y2="10"></line>
                    </svg>
                    <span>${note.date}</span>
                </div>
            </div>
            <div class="note-body">
                ${note.content_html}
            </div>
            <div class="note-card-actions">
                <button class="btn-card-tweet" aria-label="Compose tweet for this update">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                    </svg>
                    <span>Draft Tweet</span>
                </button>
            </div>
        `;
        
        // Card Click Listener
        card.addEventListener('click', (e) => {
            // Prevent twice trigger if clicked on specific buttons inside
            if (e.target.closest('a')) return;
            selectNote(note);
        });
        
        // Direct tweet button listener inside card
        const cardTweetBtn = card.querySelector('.btn-card-tweet');
        cardTweetBtn.addEventListener('click', (e) => {
            e.stopPropagation(); // Stop note select click
            selectNote(note);
            // Focus on textarea for quick edit
            setTimeout(() => tweetTextarea.focus(), 150);
        });
        
        notesFeed.appendChild(card);
    });
}

// Select a release note update to load into Composer
function selectNote(note) {
    selectedNote = note;
    
    // Highlight in feed
    document.querySelectorAll('.note-card').forEach(card => {
        if (card.getAttribute('data-id') === note.id) {
            card.classList.add('selected');
        } else {
            card.classList.remove('selected');
        }
    });
    
    // Setup composer panel
    composerPlaceholder.classList.add('hidden');
    composerActive.classList.remove('hidden');
    
    composerTypeBadge.textContent = note.type;
    composerTypeBadge.style.borderColor = `hsl(var(--color-${note.type.toLowerCase().includes('breaking') ? 'breaking' : note.type.toLowerCase().includes('feature') ? 'feature' : note.type.toLowerCase().includes('announcement') ? 'announcement' : 'issue'}))`;
    composerDateText.textContent = note.date;
    composerHtmlPreview.innerHTML = note.content_html;
    
    // Format default text based on current preset
    generateTweetDraft();
}

// Presets styling configuration
function setPreset(preset) {
    currentPreset = preset;
    document.querySelectorAll('.btn-preset').forEach(btn => btn.classList.remove('active'));
    document.getElementById(`preset-${preset}`).classList.add('active');
    
    if (selectedNote) {
        generateTweetDraft();
    }
}

// Formats draft text automatically fitting limits
function generateTweetDraft() {
    if (!selectedNote) return;
    
    const date = selectedNote.date;
    const type = selectedNote.type.toUpperCase();
    const link = selectedNote.link || 'https://cloud.google.com/bigquery/docs/release-notes';
    
    let draftText = '';
    
    // Basic text cleaner to extract bullet items and short paragraphs
    let rawText = selectedNote.content_text;
    
    if (currentPreset === 'summary') {
        // [TYPE] BigQuery Update (Date): 
        // Summary text...
        // Link
        const prefix = `🚀 #BigQuery ${type} (${date}):\n`;
        const suffix = `\n\n🔗 ${link}`;
        const reservedLen = prefix.length + suffix.length;
        const maxContentLen = TWEET_LIMIT - reservedLen;
        
        let cleanedContent = rawText;
        if (cleanedContent.length > maxContentLen) {
            cleanedContent = cleanedContent.substring(0, maxContentLen - 3) + '...';
        }
        draftText = `${prefix}${cleanedContent}${suffix}`;
        
    } else if (currentPreset === 'quote') {
        // "Quote text..."
        // - GCP BigQuery Release Notes (Date)
        // Link
        const prefix = `“`;
        const suffix = `”\n\n- GCP #BigQuery Notes (${date})\n🔗 ${link}`;
        const reservedLen = prefix.length + suffix.length;
        const maxContentLen = TWEET_LIMIT - reservedLen;
        
        let cleanedContent = rawText;
        if (cleanedContent.length > maxContentLen) {
            cleanedContent = cleanedContent.substring(0, maxContentLen - 3) + '...';
        }
        draftText = `${prefix}${cleanedContent}${suffix}`;
        
    } else if (currentPreset === 'emoji') {
        // 🔥 BigQuery Announcement!
        // 📅 Date: June 15
        // 💡 Details...
        // Link
        const prefix = `🔥 #BigQuery ${type} Update!\n📅 ${date}\n\n💡 `;
        const suffix = `\n\n👉 Learn more: ${link}`;
        const reservedLen = prefix.length + suffix.length;
        const maxContentLen = TWEET_LIMIT - reservedLen;
        
        let cleanedContent = rawText;
        if (cleanedContent.length > maxContentLen) {
            cleanedContent = cleanedContent.substring(0, maxContentLen - 3) + '...';
        }
        draftText = `${prefix}${cleanedContent}${suffix}`;
    }
    
    tweetTextarea.value = draftText;
    updateCharCounter();
}

// Update Character Counter progress ring
function updateCharCounter() {
    const text = tweetTextarea.value;
    const len = text.length;
    const remaining = TWEET_LIMIT - len;
    
    charCountText.textContent = remaining;
    
    // Update progress circle indicator
    const circle = charProgress;
    const radius = circle.r.baseVal.value;
    const circumference = 2 * Math.PI * radius; // 69.11
    
    // Clamp percentage between 0 and 100
    const pct = Math.min(len / TWEET_LIMIT, 1);
    const strokeDashoffset = circumference - (pct * circumference);
    
    circle.style.strokeDashoffset = strokeDashoffset;
    
    // Color warnings based on remaining length
    const counterContainer = document.querySelector('.char-counter');
    counterContainer.className = 'char-counter'; // reset
    
    if (remaining < 0) {
        counterContainer.classList.add('char-danger');
        tweetBtn.disabled = true;
    } else if (remaining <= 30) {
        counterContainer.classList.add('char-warning');
        tweetBtn.disabled = false;
    } else {
        tweetBtn.disabled = false;
    }
}

// Launch Tweet Intent on X
function launchTweet() {
    const tweetText = tweetTextarea.value;
    if (tweetText.length > TWEET_LIMIT) {
        alert("Your tweet exceeds the 280-character limit! Please shorten the text.");
        return;
    }
    
    const encodedText = encodeURIComponent(tweetText);
    const intentUrl = `https://twitter.com/intent/tweet?text=${encodedText}`;
    
    // Open in a new tab safely
    window.open(intentUrl, '_blank', 'noopener,noreferrer');
}
