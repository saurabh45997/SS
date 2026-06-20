// Application State
const state = {
    rawEntries: [],
    parsedUpdates: [],
    filters: {
        search: '',
        types: new Set() // Selected types to FILTER BY (empty means show all)
    },
    selectedUpdateId: null,
    lastFetchedTime: null
};

// DOM Elements
const DOM = {
    searchInput: document.getElementById('search-input'),
    clearSearchBtn: document.getElementById('clear-search'),
    typeFiltersContainer: document.getElementById('type-filters-container'),
    notesTimeline: document.getElementById('notes-timeline'),
    loadingOverlay: document.getElementById('loading-overlay'),
    errorState: document.getElementById('error-state'),
    errorMessage: document.getElementById('error-message'),
    emptyState: document.getElementById('empty-state'),
    retryBtn: document.getElementById('retry-btn'),
    resetFiltersBtn: document.getElementById('reset-filters-btn'),
    refreshBtn: document.getElementById('refresh-btn'),
    refreshIcon: document.getElementById('refresh-icon'),
    feedStatus: document.getElementById('feed-status'),
    
    // Statistics
    statTotal: document.getElementById('stat-total'),
    statFeatures: document.getElementById('stat-features'),
    statAnnouncements: document.getElementById('stat-announcements'),
    statIssues: document.getElementById('stat-issues'),
    statCards: document.querySelectorAll('.stat-card'),
    
    // Composer
    composerEmptyState: document.getElementById('composer-empty-state'),
    composerActiveState: document.getElementById('composer-active-state'),
    activeBadge: document.getElementById('active-badge'),
    selectedTypeBadge: document.getElementById('selected-type-badge'),
    selectedDate: document.getElementById('selected-date'),
    selectedSnippet: document.getElementById('selected-snippet'),
    tweetTextarea: document.getElementById('tweet-textarea'),
    autoSuggestBtn: document.getElementById('auto-suggest-btn'),
    charCurrent: document.getElementById('char-current'),
    charLimit: document.getElementById('char-limit'),
    charProgressCircle: document.getElementById('char-progress-circle'),
    limitWarning: document.getElementById('limit-warning'),
    copyTweetBtn: document.getElementById('copy-tweet-btn'),
    tweetIntentBtn: document.getElementById('tweet-intent-btn'),
    
    // Social Preview
    twitterPreviewText: document.getElementById('twitter-preview-text'),
    toast: document.getElementById('toast'),
    toastMessage: document.getElementById('toast-message'),
    toastIcon: document.getElementById('toast-icon')
};

// SVG Progress Ring Constants
const RING_RADIUS = 9;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

// Initialize app
document.addEventListener('DOMContentLoaded', () => {
    initProgressRing();
    fetchReleaseNotes(false);
    setupEventListeners();
});

// Initialize the character counter progress ring
function initProgressRing() {
    DOM.charProgressCircle.style.strokeDasharray = `${RING_CIRCUMFERENCE} ${RING_CIRCUMFERENCE}`;
    DOM.charProgressCircle.style.strokeDashoffset = RING_CIRCUMFERENCE;
}

// Fetch notes from Flask API
async function fetchReleaseNotes(forceRefresh = false) {
    showLoading(true);
    showError(false);
    DOM.emptyState.style.display = 'none';
    
    if (forceRefresh) {
        DOM.refreshIcon.classList.add('spinning');
        DOM.refreshBtn.disabled = true;
    }
    
    try {
        const response = await fetch(`/api/release-notes${forceRefresh ? '?refresh=true' : ''}`);
        const result = await response.json();
        
        if (!result.success) {
            throw new Error(result.error || 'Failed to fetch release notes.');
        }
        
        state.rawEntries = result.entries;
        state.lastFetchedTime = result.last_fetched;
        
        processReleaseNotes();
        updateUI();
        
        // Auto-select the first update if available
        if (state.parsedUpdates.length > 0) {
            selectUpdate(state.parsedUpdates[0].subId);
        }
        
    } catch (error) {
        console.error('Error fetching release notes:', error);
        showError(true, error.message);
    } finally {
        showLoading(false);
        if (forceRefresh) {
            DOM.refreshIcon.classList.remove('spinning');
            DOM.refreshBtn.disabled = false;
        }
    }
}

// Process XML feed entries and break them down into separate sub-updates
function processReleaseNotes() {
    state.parsedUpdates = [];
    let idCounter = 0;
    
    state.rawEntries.forEach(entry => {
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = entry.content;
        
        const children = Array.from(tempDiv.children);
        let currentType = 'unknown';
        let currentElements = [];
        
        const saveBlock = () => {
            if (currentElements.length > 0) {
                const blockDiv = document.createElement('div');
                currentElements.forEach(el => blockDiv.appendChild(el.cloneNode(true)));
                
                const htmlContent = blockDiv.innerHTML;
                const textContent = blockDiv.textContent.trim();
                
                // Clean the category type
                let typeClean = currentType.toLowerCase().trim();
                if (typeClean.includes('feature')) typeClean = 'feature';
                else if (typeClean.includes('announcement')) typeClean = 'announcement';
                else if (typeClean.includes('issue')) typeClean = 'issue';
                else if (typeClean.includes('deprecation')) typeClean = 'deprecation';
                else typeClean = 'unknown';
                
                state.parsedUpdates.push({
                    subId: `update-${idCounter++}`,
                    rawEntryId: entry.id,
                    date: entry.title, // e.g. "June 17, 2026"
                    timestamp: new Date(entry.updated),
                    type: typeClean,
                    typeName: currentType.charAt(0).toUpperCase() + currentType.slice(1).toLowerCase(),
                    contentHtml: htmlContent,
                    contentText: textContent,
                    link: entry.link
                });
                
                currentElements = [];
            }
        };
        
        if (children.length === 0) {
            // Fallback for flat layout
            state.parsedUpdates.push({
                subId: `update-${idCounter++}`,
                rawEntryId: entry.id,
                date: entry.title,
                timestamp: new Date(entry.updated),
                type: 'unknown',
                typeName: 'Update',
                contentHtml: entry.content,
                contentText: tempDiv.textContent.trim(),
                link: entry.link
            });
            return;
        }
        
        children.forEach(child => {
            if (child.tagName === 'H3' || child.tagName === 'H4') {
                saveBlock();
                currentType = child.textContent.trim();
            } else {
                currentElements.push(child);
            }
        });
        
        saveBlock(); // Save trailing block
    });
    
    // Sort updates chronologically (newest first)
    state.parsedUpdates.sort((a, b) => b.timestamp - a.timestamp);
}

// Update the entire user interface
function updateUI() {
    updateFeedStatusLabel();
    renderTypeFilters();
    updateStatistics();
    renderTimeline();
}

// Update the "Last updated" time text
function updateFeedStatusLabel() {
    if (!state.lastFetchedTime) {
        DOM.feedStatus.textContent = 'Never updated';
        return;
    }
    
    const date = new Date(state.lastFetchedTime * 1000);
    const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    DOM.feedStatus.textContent = `Last loaded at ${timeStr}`;
}

// Render dynamic type filters in sidebar
function renderTypeFilters() {
    // Count occurrences of each type
    const counts = { feature: 0, announcement: 0, issue: 0, deprecation: 0, unknown: 0 };
    state.parsedUpdates.forEach(up => {
        if (counts[up.type] !== undefined) counts[up.type]++;
        else counts.unknown++;
    });
    
    const filterTypes = [
        { key: 'feature', name: 'Features', icon: 'fa-gift', colorClass: 'active-feature' },
        { key: 'announcement', name: 'Announcements', icon: 'fa-bullhorn', colorClass: 'active-announcement' },
        { key: 'issue', name: 'Issues', icon: 'fa-circle-exclamation', colorClass: 'active-issue' },
        { key: 'deprecation', name: 'Deprecations', icon: 'fa-trash-can', colorClass: 'active-deprecation' }
    ];
    
    DOM.typeFiltersContainer.innerHTML = '';
    
    filterTypes.forEach(t => {
        if (counts[t.key] === 0) return; // Skip if no updates of this type exist
        
        const isActive = state.filters.types.has(t.key);
        const label = document.createElement('label');
        label.className = `type-checkbox-label ${isActive ? t.colorClass : ''}`;
        label.dataset.type = t.key;
        
        label.innerHTML = `
            <div class="type-left">
                <i class="fa-solid ${t.icon} type-icon"></i>
                <span>${t.name}</span>
            </div>
            <input type="checkbox" ${isActive ? 'checked' : ''}>
            <span class="type-count">${counts[t.key]}</span>
        `;
        
        label.addEventListener('click', (e) => {
            e.preventDefault();
            toggleTypeFilter(t.key);
        });
        
        DOM.typeFiltersContainer.appendChild(label);
    });
}

// Update the statistics section in the sidebar
function updateStatistics() {
    const total = state.parsedUpdates.length;
    const features = state.parsedUpdates.filter(u => u.type === 'feature').length;
    const announcements = state.parsedUpdates.filter(u => u.type === 'announcement').length;
    const issues = state.parsedUpdates.filter(u => u.type === 'issue').length;
    
    DOM.statTotal.textContent = total;
    DOM.statFeatures.textContent = features;
    DOM.statAnnouncements.textContent = announcements;
    DOM.statIssues.textContent = issues;
}

// Render the main chronological updates list
function renderTimeline() {
    DOM.notesTimeline.innerHTML = '';
    
    const filteredUpdates = getFilteredUpdates();
    
    if (filteredUpdates.length === 0) {
        DOM.emptyState.style.display = 'flex';
        return;
    }
    
    DOM.emptyState.style.display = 'none';
    
    // Group filtered updates by date
    const groups = {};
    filteredUpdates.forEach(up => {
        if (!groups[up.date]) {
            groups[up.date] = [];
        }
        groups[up.date].push(up);
    });
    
    // Render groups
    Object.keys(groups).forEach(date => {
        const updates = groups[date];
        
        const dayGroup = document.createElement('div');
        dayGroup.className = 'day-group';
        
        const dayHeader = document.createElement('div');
        dayHeader.className = 'day-header';
        dayHeader.innerHTML = `
            <div class="day-dot"></div>
            <div class="day-title">${date}</div>
        `;
        
        const updatesContainer = document.createElement('div');
        updatesContainer.className = 'day-updates-container';
        
        updates.forEach(up => {
            const card = document.createElement('div');
            const isSelected = state.selectedUpdateId === up.subId;
            card.className = `update-card type-${up.type} ${isSelected ? 'selected' : ''}`;
            card.dataset.id = up.subId;
            
            let iconClass = 'fa-info-circle';
            if (up.type === 'feature') iconClass = 'fa-gift';
            else if (up.type === 'announcement') iconClass = 'fa-bullhorn';
            else if (up.type === 'issue') iconClass = 'fa-circle-exclamation';
            else if (up.type === 'deprecation') iconClass = 'fa-trash-can';
            
            card.innerHTML = `
                <div class="update-card-header">
                    <span class="badge">
                        <i class="fa-solid ${iconClass}"></i> ${up.typeName}
                    </span>
                    <div class="card-select-indicator">
                        <i class="fa-solid fa-check"></i>
                    </div>
                </div>
                <div class="update-card-body">
                    ${up.contentHtml}
                </div>
            `;
            
            card.addEventListener('click', () => {
                selectUpdate(up.subId);
            });
            
            updatesContainer.appendChild(card);
        });
        
        dayGroup.appendChild(dayHeader);
        dayGroup.appendChild(updatesContainer);
        DOM.notesTimeline.appendChild(dayGroup);
    });
}

// Get updates filtered by search term and selected categories
function getFilteredUpdates() {
    return state.parsedUpdates.filter(up => {
        // Category filtering
        if (state.filters.types.size > 0 && !state.filters.types.has(up.type)) {
            return false;
        }
        
        // Search text filtering
        if (state.filters.search) {
            const query = state.filters.search.toLowerCase();
            const dateMatch = up.date.toLowerCase().includes(query);
            const contentMatch = up.contentText.toLowerCase().includes(query);
            const typeMatch = up.typeName.toLowerCase().includes(query);
            
            if (!dateMatch && !contentMatch && !typeMatch) {
                return false;
            }
        }
        
        return true;
    });
}

// Toggle a specific type filter in the sidebar
function toggleTypeFilter(type) {
    if (state.filters.types.has(type)) {
        state.filters.types.delete(type);
    } else {
        state.filters.types.add(type);
    }
    
    // Re-render
    renderTypeFilters();
    renderTimeline();
    
    // Check if the selected card is filtered out
    validateSelectionVisibility();
}

// Select an update to draft a Tweet
function selectUpdate(subId) {
    // Unselect previous
    if (state.selectedUpdateId) {
        const prevCard = document.querySelector(`.update-card[data-id="${state.selectedUpdateId}"]`);
        if (prevCard) prevCard.classList.remove('selected');
    }
    
    state.selectedUpdateId = subId;
    
    const update = state.parsedUpdates.find(u => u.subId === subId);
    if (!update) return;
    
    // Select card
    const card = document.querySelector(`.update-card[data-id="${subId}"]`);
    if (card) card.classList.add('selected');
    
    // Show active state in composer
    DOM.composerEmptyState.style.display = 'none';
    DOM.composerActiveState.style.display = 'flex';
    DOM.activeBadge.style.display = 'inline-block';
    
    // Pop composer elements
    DOM.selectedTypeBadge.className = `badge`;
    DOM.selectedTypeBadge.classList.add(`type-${update.type}`);
    
    let iconClass = 'fa-info-circle';
    if (update.type === 'feature') iconClass = 'fa-gift';
    else if (update.type === 'announcement') iconClass = 'fa-bullhorn';
    else if (update.type === 'issue') iconClass = 'fa-circle-exclamation';
    else if (update.type === 'deprecation') iconClass = 'fa-trash-can';
    
    DOM.selectedTypeBadge.innerHTML = `<i class="fa-solid ${iconClass}"></i> ${update.typeName}`;
    DOM.selectedDate.textContent = update.date;
    DOM.selectedSnippet.textContent = update.contentText;
    
    // Draft the tweet
    draftAutoTweet(update);
}

// Generate the draft tweet based on release note details
function draftAutoTweet(update) {
    const header = `🚀 #BigQuery Update: [${update.typeName}]\n📅 ${update.date}\n\n`;
    const hashtags = `\n\n#GoogleCloud #DataEngineering #BigQuery`;
    
    // Calculate space for link and header/footer
    // Twitter web intent shortens links, but let's budget ~23 chars for the link URL
    const fixedLength = header.length + hashtags.length + 30; 
    const maxDescLength = 280 - fixedLength;
    
    let desc = update.contentText;
    // Strip trailing periods or extra whitespaces
    desc = desc.replace(/\s+/g, ' ').trim();
    
    if (desc.length > maxDescLength) {
        desc = desc.substring(0, maxDescLength - 3) + '...';
    }
    
    const linkSection = `\n🔗 Read details: ${update.link}`;
    const fullTweet = `${header}${desc}${linkSection}${hashtags}`;
    
    DOM.tweetTextarea.value = fullTweet;
    handleTweetTextChange();
}

// Check if currently selected update is still visible after filtering
function validateSelectionVisibility() {
    if (!state.selectedUpdateId) return;
    
    const filtered = getFilteredUpdates();
    const isVisible = filtered.some(u => u.subId === state.selectedUpdateId);
    
    if (!isVisible) {
        // Reset selection state
        state.selectedUpdateId = null;
        DOM.composerActiveState.style.display = 'none';
        DOM.composerEmptyState.style.display = 'flex';
        DOM.activeBadge.style.display = 'none';
    }
}

// Sync character counters and mock Twitter preview when text area changes
function handleTweetTextChange() {
    const text = DOM.tweetTextarea.value;
    const length = text.length;
    
    // Character limit configuration (standard is 280)
    const limit = 280;
    DOM.charCurrent.textContent = length;
    
    // Validate character limit
    if (length > limit) {
        DOM.charProgressCircle.style.stroke = 'var(--accent-rose)';
        DOM.limitWarning.style.display = 'block';
        DOM.tweetIntentBtn.disabled = true;
    } else {
        DOM.charProgressCircle.style.stroke = 'var(--accent-emerald)';
        DOM.limitWarning.style.display = 'none';
        DOM.tweetIntentBtn.disabled = false;
        
        // Change warning to amber if close to limit (e.g. 20 chars left)
        if (limit - length <= 20) {
            DOM.charProgressCircle.style.stroke = 'var(--accent-amber)';
        }
    }
    
    // Update SVG progress ring
    const percentage = Math.min(length / limit, 1);
    const offset = RING_CIRCUMFERENCE - (percentage * RING_CIRCUMFERENCE);
    DOM.charProgressCircle.style.strokeDashoffset = offset;
    
    // Update Mock Twitter preview
    // Style links and hashtags dynamically for realism!
    let formattedText = text
        .replace(/#(\w+)/g, '<span class="hashtag">#$1</span>')
        .replace(/(https?:\/\/[^\s]+)/g, '<span class="link">$1</span>');
    
    DOM.twitterPreviewText.innerHTML = formattedText;
}

// Show toast notifications
function showToast(message, type = 'success') {
    DOM.toastMessage.textContent = message;
    
    if (type === 'success') {
        DOM.toastIcon.className = 'fa-solid fa-check-circle toast-icon';
        DOM.toast.style.borderColor = 'var(--accent-emerald)';
        DOM.toastIcon.style.color = 'var(--accent-emerald)';
    } else {
        DOM.toastIcon.className = 'fa-solid fa-circle-exclamation toast-icon';
        DOM.toast.style.borderColor = 'var(--accent-rose)';
        DOM.toastIcon.style.color = 'var(--accent-rose)';
    }
    
    DOM.toast.classList.add('show');
    
    setTimeout(() => {
        DOM.toast.classList.remove('show');
    }, 3000);
}

// Show/Hide page loaders
function showLoading(isLoading) {
    DOM.loadingOverlay.style.opacity = isLoading ? '1' : '0';
    DOM.loadingOverlay.style.pointerEvents = isLoading ? 'all' : 'none';
}

// Show/Hide error screens
function showError(hasError, message = '') {
    if (hasError) {
        DOM.errorMessage.textContent = message;
        DOM.errorState.style.display = 'flex';
        DOM.notesTimeline.style.display = 'none';
    } else {
        DOM.errorState.style.display = 'none';
        DOM.notesTimeline.style.display = 'block';
    }
}

// Set up UI listeners
function setupEventListeners() {
    // Search inputs
    DOM.searchInput.addEventListener('input', (e) => {
        state.filters.search = e.target.value;
        DOM.clearSearchBtn.style.display = e.target.value ? 'block' : 'none';
        renderTimeline();
        validateSelectionVisibility();
    });
    
    DOM.clearSearchBtn.addEventListener('click', () => {
        DOM.searchInput.value = '';
        state.filters.search = '';
        DOM.clearSearchBtn.style.display = 'none';
        renderTimeline();
        validateSelectionVisibility();
    });
    
    // Refresh feed button
    DOM.refreshBtn.addEventListener('click', () => {
        fetchReleaseNotes(true);
    });
    
    // Error retry button
    DOM.retryBtn.addEventListener('click', () => {
        fetchReleaseNotes(true);
    });
    
    // Filter reset buttons
    DOM.resetFiltersBtn.addEventListener('click', resetFilters);
    DOM.resetFiltersBtn.addEventListener('click', () => {
        resetFilters();
        showToast('Filters reset successfully');
    });
    
    // Live text changes in composer
    DOM.tweetTextarea.addEventListener('input', handleTweetTextChange);
    
    // Auto Draft regeneration
    DOM.autoSuggestBtn.addEventListener('click', () => {
        const update = state.parsedUpdates.find(u => u.subId === state.selectedUpdateId);
        if (update) {
            draftAutoTweet(update);
            showToast('Draft auto-regenerated!');
        }
    });
    
    // Copy Tweet button
    DOM.copyTweetBtn.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(DOM.tweetTextarea.value);
            showToast('Tweet copied to clipboard!');
        } catch (err) {
            console.error('Failed to copy text:', err);
            showToast('Failed to copy text.', 'error');
        }
    });
    
    // Post Tweet on X (opens Intent)
    DOM.tweetIntentBtn.addEventListener('click', () => {
        const text = encodeURIComponent(DOM.tweetTextarea.value);
        const url = `https://twitter.com/intent/tweet?text=${text}`;
        window.open(url, '_blank');
    });
    
    // Statistics cards click to filter
    DOM.statCards.forEach(card => {
        card.addEventListener('click', () => {
            const filterType = card.dataset.filter;
            
            // Reset types filters first
            state.filters.types.clear();
            
            if (filterType !== 'all') {
                state.filters.types.add(filterType);
            }
            
            renderTypeFilters();
            renderTimeline();
            validateSelectionVisibility();
            
            showToast(`Filtering by: ${filterType === 'all' ? 'All' : filterType.toUpperCase()}`);
        });
    });
}

// Reset all filter fields
function resetFilters() {
    DOM.searchInput.value = '';
    state.filters.search = '';
    DOM.clearSearchBtn.style.display = 'none';
    state.filters.types.clear();
    renderTypeFilters();
    renderTimeline();
    validateSelectionVisibility();
}
