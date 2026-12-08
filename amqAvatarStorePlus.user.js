// ==UserScript==
// @name         AMQ Avatar Store Plus
// @namespace    https://github.com/kempanator
// @version      0.13
// @description  More features for the avatar store
// @author       kempanator
// @match        https://*.animemusicquiz.com/*
// @grant        none
// @require      https://github.com/joske2865/AMQ-Scripts/raw/master/common/amqScriptInfo.js
// @downloadURL  https://github.com/kempanator/amq-scripts/raw/main/amqAvatarStorePlus.user.js
// @updateURL    https://github.com/kempanator/amq-scripts/raw/main/amqAvatarStorePlus.user.js
// ==/UserScript==

/*
IMPORTANT: disable these scripts before installing
- skin plus by mxyuki

New Features:
- Improved filtering system
- Option to hide filtered-out avatars instead of dimming them
- Search avatar colors, jump to the next match
- Display skin ownership counts
- Bulk buy multiple skins on the current page
- Wishlist for individual skins (click a heart on a tile)
- Resonance estimates, roll previews, and target navigation
- Set a custom size for store avatar tiles
- Randomize your current avatar and background
- Unhide and fix filtering for event skins
*/

"use strict";
if (typeof Listener === "undefined") return;

let avatarTileWidth;
let avatarTileGap;
let avatarInfoLogging;
let disableBulkBuy;
let legacyAvatarStoreFilters;
let hideFilteredAvatars;
let wishlist;
let wishlistSort;
let $modernFilters;
let $legacyFilters;
let $searchInput;
let $wishlist;
let $aspColorNames;
let aspStoreColorCatalogRankMap = new Map();
let hotkeyController;

const hotkeyActions = {
    toggleStore: {
        label: "Toggle Avatar Store",
        enabled: (event) => !event.repeat,
        run: () => storeWindow.toggle()
    },
    prevPage: {
        label: "Prev Page",
        enabled: () => storeWindow.open,
        run: () => {
            navigateOutfitPage(-1);
        }
    },
    nextPage: {
        label: "Next Page",
        enabled: () => storeWindow.open,
        run: () => {
            navigateOutfitPage(1);
        }
    }
};

const BULK_BUY_DELAY_MS = 200;
const TILE_DIMENSION_PROPERTIES = {
    avatarTileWidth: ["width"],
    avatarTileGap: ["column-gap", "margin-bottom"],
};
const CURRENCY_BASE_URL = "https://animemusicquiz.com/cdn/v1/ui/currency/30px/";
const TIER_MAP = {
    0: {
        name: "Standard",
        title: "Note-priced skins",
        icon: { type: "img", src: `/img/ui/currency/Icon_Normal.svg` },
        amount: null,
    },
    1: {
        name: "Common",
        title: "Common ticket tier",
        icon: { type: "img", src: `${CURRENCY_BASE_URL}ticket1.webp` },
        amount: 20,
    },
    2: {
        name: "Rare",
        title: "Rare ticket tier",
        icon: { type: "img", src: `${CURRENCY_BASE_URL}ticket2.webp` },
        amount: 60,
    },
    3: {
        name: "Epic",
        title: "Epic ticket tier",
        icon: { type: "img", src: `${CURRENCY_BASE_URL}ticket3.webp` },
        amount: 200,
    },
    4: {
        name: "Legendary",
        title: "Legendary ticket tier",
        icon: { type: "img", src: `${CURRENCY_BASE_URL}ticket4.webp` },
        amount: 700,
    },
    5: {
        name: "Unique",
        title: "Unique skin",
        icon: { type: "fa", classes: "fa fa-question-circle-o" },
        amount: null,
    },
}

const WISHLIST_EMPTY_HTML = '<p class="asp-wishlist-empty">No skins saved yet. Click the heart on an avatar tile to save.</p>';

// Initialize once AMQ finishes loading
function startScript() {
    initializeState();
    const loadingScreen = document.querySelector("#loadingScreen");
    if (loadingScreen.classList.contains("hidden")) {
        setup();
        return;
    }
    const observer = new MutationObserver(() => {
        if (!loadingScreen.classList.contains("hidden")) return;
        observer.disconnect();
        setup();
    });
    observer.observe(loadingScreen, { attributes: true, attributeFilter: ["class"] });
}

// Restore preferences and create runtime state before startup
function initializeState() {
    const settings = loadSettings();
    applySettingsData(settings);
    hotkeyController = new HotkeyController({
        actions: hotkeyActions,
        savedBindings: settings.hotKeys,
        onChange: saveSettings
    });
}

// Set up the store interface and connect it to AMQ
function setup() {
    setupFilters();
    setupPanels();
    setupAvatarControls();
    installStoreHooks();
    setupSearch();
    setupWishlist();
    setupResonance();
    setupSettings();
    bindStoreOwnershipListeners();

    applyAspStoreTopPanelsMode();
    applyStyles();

    AMQ_addScriptData({
        name: "Avatar Store Plus",
        author: "kempanator",
        version: GM_info.script.version,
        link: "https://github.com/kempanator/amq-scripts/raw/main/amqAvatarStorePlus.user.js",
        description: `
            <b>Adds new features to the avatar store:</b>
            <ul>
                <li>Improved filtering system</li>
                <li>Option to hide filtered-out avatars instead of dimming them</li>
                <li>Search avatar colors, jump to the next match</li>
                <li>Display skin ownership counts</li>
                <li>Bulk buy multiple skins on the current page</li>
                <li>Wishlist for individual skins (click a heart on a tile)</li>
                <li>Resonance estimates, roll previews, and target navigation</li>
                <li>Set a custom size for store avatar tiles</li>
                <li>Randomize your current avatar and background</li>
                <li>Unhide and fix filtering for event skins</li>
            </ul>
        `
    });
}

// Build the modern filter controls and retain AMQ’s original filter header
function setupFilters() {
    const $top = $("#swRightColumnTop");
    $modernFilters = $(`
        <div id="aspModernStoreTopFilters">
            <div class="asp-stf-heading-row">
                <div class="asp-stf-heading">Filters</div>
                <span id="aspStfFilterCount" class="asp-stf-heading-count" title=""></span>
                <button type="button" id="aspModernFiltersReset" class="asp-stf-reset" title="Reset filters to defaults">Reset</button>
            </div>
            <div class="asp-stf-row" data-asp-stf-axis="ownership" style="margin: 5px 0 0 30px;">
                <span class="asp-stf-label">Ownership</span>
                <div class="asp-stf-segs">
                    <button type="button" class="asp-stf-seg active" data-asp-stf-value="all">All</button>
                    <span class="asp-stf-sep">|</span>
                    <button type="button" class="asp-stf-seg" data-asp-stf-value="unlocked">Unlocked</button>
                    <span class="asp-stf-sep">|</span>
                    <button type="button" class="asp-stf-seg" data-asp-stf-value="locked">Locked</button>
                </div>
            </div>
            <div class="asp-stf-row" data-asp-stf-axis="release" style="margin: 3px 0 0 18px;">
                <span class="asp-stf-label">Release</span>
                <div class="asp-stf-segs">
                    <button type="button" class="asp-stf-seg active" data-asp-stf-value="all">All</button>
                    <span class="asp-stf-sep">|</span>
                    <button type="button" class="asp-stf-seg" data-asp-stf-value="available">Available</button>
                    <span class="asp-stf-sep">|</span>
                    <button type="button" class="asp-stf-seg" data-asp-stf-value="unavailable">Unavailable</button>
                </div>
            </div>
            <div class="asp-stf-row" data-asp-stf-axis="rotation" style="margin: 3px 0 0 5px;">
                <span class="asp-stf-label">Rotation</span>
                <div class="asp-stf-segs">
                    <button type="button" class="asp-stf-seg active" data-asp-stf-value="all">All</button>
                    <span class="asp-stf-sep">|</span>
                    <button type="button" class="asp-stf-seg" data-asp-stf-value="limited">Limited</button>
                    <span class="asp-stf-sep">|</span>
                    <button type="button" class="asp-stf-seg" data-asp-stf-value="permanent">Permanent</button>
                </div>
            </div>
            <div class="asp-stf-row" data-asp-stf-axis="costTier" style="margin: 2px 0 0 -10px;">
                <span class="asp-stf-label">Cost tier</span>
                <div class="asp-stf-tiers-cluster">
                    <div class="asp-stf-tiers">
                        <button type="button" class="asp-stf-tier active" data-asp-tier="0" title="${TIER_MAP[0].title}">
                            <img class="asp-stf-tier-img" src="${TIER_MAP[0].icon.src}" alt="" decoding="async"></button>
                        <button type="button" class="asp-stf-tier active" data-asp-tier="1" title="${TIER_MAP[1].title}">
                            <img class="asp-stf-tier-img" src="${TIER_MAP[1].icon.src}" alt="" decoding="async"></button>
                        <button type="button" class="asp-stf-tier active" data-asp-tier="2" title="${TIER_MAP[2].title}">
                            <img class="asp-stf-tier-img" src="${TIER_MAP[2].icon.src}" alt="" decoding="async"></button>
                        <button type="button" class="asp-stf-tier active" data-asp-tier="3" title="${TIER_MAP[3].title}">
                            <img class="asp-stf-tier-img" src="${TIER_MAP[3].icon.src}" alt="" decoding="async"></button>
                        <button type="button" class="asp-stf-tier active" data-asp-tier="4" title="${TIER_MAP[4].title}">
                            <img class="asp-stf-tier-img" src="${TIER_MAP[4].icon.src}" alt="" decoding="async"></button>
                        <button type="button" class="asp-stf-tier active" data-asp-tier="5" title="${TIER_MAP[5].title}">
                            <i class="${TIER_MAP[5].icon.classes} asp-stf-tier-icon" aria-hidden="true"></i></button>
                    </div>
                </div>
            </div>
        </div>`);
    $legacyFilters = $(`<div id="aspLegacyStoreTopFilters"></div>`);
    $top.children().appendTo($legacyFilters);
    legacyAvatarStoreFilters ? $modernFilters.hide() : $legacyFilters.hide();
    $top.append($legacyFilters, $modernFilters);

    $("#aspModernFiltersReset").on("click", function () {
        $modernFilters.find(".asp-stf-row").each(function () {
            const $row = $(this);
            if ($row.attr("data-asp-stf-axis") === "costTier") {
                $row.find(".asp-stf-tier").addClass("active");
            }
            else {
                $row.find(".asp-stf-seg").removeClass("active");
                $row.find('.asp-stf-seg[data-asp-stf-value="all"]').addClass("active");
            }
        });
        applyAspStoreTopFilters();
    });
    $modernFilters.on("click", ".asp-stf-seg", function () {
        const $btn = $(this);
        const $row = $btn.closest(".asp-stf-row");
        $row.find(".asp-stf-seg").removeClass("active");
        $btn.addClass("active");
        applyAspStoreTopFilters();
    });
    $modernFilters.on("click", ".asp-stf-tier", function () {
        const $btn = $(this);
        $btn.toggleClass("active");
        applyAspStoreTopFilters();
    });
}

// Mount the store’s tab buttons and panels
function setupPanels() {
    // Create tab container (tab buttons)
    const $tabContainer = $(`
        <div id="aspAvatarTabContainer" class="tabContainer">
            <button type="button" id="aspAvatarTab" class="tab clickAble selected" data-tab="aspAvatar"><span>Avatar</span></button>
            <button type="button" id="aspSearchTab" class="tab clickAble" data-tab="aspSearch"><span>Search</span></button>
            <button type="button" id="aspWishlistTab" class="tab clickAble" data-tab="aspWishlist"><span>Wishlist</span></button>
            <button type="button" id="aspSettingsTab" class="tab clickAble" data-tab="aspSettings"><span>Settings</span></button>
        </div>
    `);

    // Create avatar container and move existing children into it
    const $avatarContainer = $(`<div id="aspAvatarContainer" class="tabSection" data-tab="aspAvatar"></div>`);
    const $bottomInner = $("#swRightColumnBottomInner");
    $bottomInner
        .children()
        .not(".ps__scrollbar-x-rail, .ps__scrollbar-y-rail")
        .appendTo($avatarContainer);
    $avatarContainer.find("#swRightColumnActionButtonContainer").after($(`
        <div id="aspAvatarButtonRow">
            <div class="asp-goto-group">
                <span style="font-size: 20px;">Find</span>
                <div class="btn-group" role="group">
                    <button type="button" id="aspGoToAvatarBtn" class="btn btn-default asp-goto-btn" title="Open the current avatar in the store">
                        <i class="fa fa-user" aria-hidden="true"></i>
                    </button>
                    <button type="button" id="aspGoToBackgroundBtn" class="btn btn-default asp-goto-btn" title="Open the current background in the store">
                        <i class="fa fa-picture-o" aria-hidden="true"></i>
                    </button>
                </div>
            </div>
            <div class="btn-group" role="group">
                <button type="button" id="aspRandomizeButton" class="btn btn-primary" title="Randomize the current avatar/background (obeys filters)">Randomize</button>
                <button type="button" id="aspRandomizeOptionsToggle" class="btn btn-primary asp-randomize-options-caret-btn" title="Show or hide randomize options">
                    <i id="aspRandomizeOptionsCaret" class="fa fa-caret-down" aria-hidden="true"></i>
                </button>
            </div>
        </div>
        <div id="aspRandomizeOptionsPanel" class="asp-randomize-options-panel" style="display: none;">
            <div class="asp-randomize-options-inner">
                <label class="aspRandLabel">
                    <input type="checkbox" id="aspRandPartAvatar" checked> Avatar
                </label>
                <label class="aspRandLabel">
                    <input type="checkbox" id="aspRandPartBackground" checked> Background
                </label>
                <label class="aspRandLabel">
                    <input type="checkbox" id="aspRandPartAccessory"> Accessory
                </label>
            </div>
        </div>
    `));

    // Search tab panel
    const $searchContainer = $(`
        <div id="aspSearchContainer" class="tabSection" data-tab="aspSearch">
            <div id="aspSearchRow">
                <input type="search" id="aspSearchInput" class="form-control" placeholder="Search avatar list…" autocomplete="off" spellcheck="false">
                <button type="button" id="aspSearchPrevBtn" class="btn btn-default asp-search-button" title="Previous outfit page (filtered by search if active) — Shift+Enter">
                    <i class="fa fa-arrow-left" aria-hidden="true"></i>
                </button>
                <button type="button" id="aspSearchNextBtn" class="btn btn-default asp-search-button" title="Next outfit page (filtered by search if active) — Enter">
                    <i class="fa fa-arrow-right" aria-hidden="true"></i>
                </button>
            </div>
            <div id="aspSearchSummary" class="asp-search-summary">
                <div id="aspSearchMatches" class="asp-search-summary-line"></div>
                <div id="aspSearchPage" class="asp-search-summary-line"></div>
            </div>
            <div id="aspContextPanel" class="asp-context-panel">
                <div id="aspContextName" class="asp-context-name">—</div>
                <div id="aspContextOwned" class="asp-context-owned">
                    <span class="asp-context-owned-label">Owned:</span>
                    <div class="asp-progress" title="Unlocked / total in this view">
                        <div id="aspContextProgressBar" class="asp-progress-bar"></div>
                        <span id="aspContextProgressText" class="asp-progress-text">0%</span>
                    </div>
                    <span id="aspContextOwnedFraction" class="asp-context-owned-fraction">0/0</span>
                </div>
                <div id="aspContextBreakdown" class="asp-context-breakdown"></div>
            </div>
            <h4>Bulk Buy</h4>
            <p class="asp-bulk-note">Store filters and search apply</p>
            <button type="button" id="aspBuyAllBtn" class="btn btn-default" title="Review matching skins on this page">Buy</button>
        </div>
    `);

    // Wishlist panel
    const $wishlistContainer = $(`
        <div id="aspWishlistContainer" class="tabSection" data-tab="aspWishlist">
            <div class="asp-wishlist-sort-bar">
                <label class="asp-wishlist-sort-label" for="aspWishlistSortMode">Sort by</label>
                <select id="aspWishlistSortMode" class="form-control asp-wishlist-sort-select" title="Wishlist sort order">
                    <option value="catalog">Catalog order</option>
                    <option value="alpha">Alphabetical</option>
                    <option value="tier">Tier</option>
                </select>
                <button type="button" id="aspWishlistSortDir" class="btn btn-default asp-wishlist-sort-dir" title="Ascending / descending">
                    <i class="fa fa-sort-amount-asc" aria-hidden="true"></i>
                </button>
            </div>
            <div id="aspWishlistList" class="asp-wishlist-list"></div>
        </div>
    `);

    // Settings panel with details and controls
    const $settingsContainer = $(`
        <div id="aspSettingsContainer" class="tabSection" data-tab="aspSettings" style="padding: 5px;">
            <div style="text-align: center;">
                <h4 style="margin: 5px 0;"><b>Avatar Store Plus</b></h4>
                <div>Created by: kempanator</div>
                <div>Version: ${GM_info.script.version}</div>
                <div>
                    <a href="https://github.com/kempanator/amq-scripts/blob/main/amqAvatarStorePlus.user.js" target="_blank" rel="noopener noreferrer">GitHub</a>
                    ·
                    <a href="https://github.com/kempanator/amq-scripts/raw/main/amqAvatarStorePlus.user.js" target="_blank" rel="noopener noreferrer">Install</a>
                </div>
            </div>
            <div class="asp-settings-h4-row">
                <h4>CSS</h4>
                <div id="aspCssSettingsInfo" class="asp-info-icon" title="">
                    <i class="fa fa-info-circle" aria-hidden="true"></i>
                </div>
            </div>
            <table class="asp-settings-tile-table">
                <tbody>
                    <tr>
                        <td><label for="aspAvatarTileWidth">Avatar tile width</label></td>
                        <td class="asp-settings-tile-value"><input type="text" id="aspAvatarTileWidth"></td>
                    </tr>
                    <tr>
                        <td><label for="aspAvatarTileGap">Avatar tile gap</label></td>
                        <td class="asp-settings-tile-value"><input type="text" id="aspAvatarTileGap"></td>
                    </tr>
                </tbody>
            </table>
            <h4>Hotkeys</h4>
            <table id="aspHotkeyTable" class="asp-settings-tile-table">
                <thead>
                    <tr>
                        <th>Action</th>
                        <th>Keybind</th>
                    </tr>
                </thead>
                <tbody>
                </tbody>
            </table>
            <h4>Backup</h4>
            <div class="asp-settings-backup-row">
                <button type="button" id="aspSettingsImport" class="btn btn-default" title="Load wishlist and settings from a JSON file">Import</button>
                <button type="button" id="aspSettingsExport" class="btn btn-default" title="Download wishlist and settings as JSON">Export</button>
            </div>
            <input type="file" id="aspSettingsImportFile" accept=".json" tabindex="-1" style="display: none;">
            <h4>Debug</h4>
            <div class="asp-settings-checkbox-row">
                <label for="aspLegacyFiltersToggle">
                    <input type="checkbox" id="aspLegacyFiltersToggle" title="Show the game’s original checkbox filters in the store header">
                    Use legacy avatar filters
                </label>
            </div>
            <div class="asp-settings-checkbox-row">
                <label for="aspHideFilteredAvatars">
                    <input type="checkbox" id="aspHideFilteredAvatars" title="Hide outfit and color tiles that do not match the current filters instead of dimming them">
                    Hide filtered-out avatars
                </label>
            </div>
            <div class="asp-settings-checkbox-row">
                <label for="aspAvatarInfoLogging">
                    <input type="checkbox" id="aspAvatarInfoLogging" title="Log store tile info on click">
                    Log store tile info on click
                </label>
            </div>
            <div class="asp-settings-checkbox-row">
                <label for="aspDisableBulkBuy">
                    <input type="checkbox" id="aspDisableBulkBuy" title="Log bulk purchases to the console, do not spend currency">
                    Disable bulk purchases
                </label>
            </div>
        </div>
    `);

    // Insert all containers in order
    $bottomInner.prepend($tabContainer, $avatarContainer, $searchContainer, $wishlistContainer, $settingsContainer);

    $searchInput = $("#aspSearchInput");
    $wishlist = $("#aspWishlistList");

    $("#aspAvatarTabContainer").on("click", ".tab[data-tab]", event => {
        switchTab(event.currentTarget.dataset.tab);
    });
    switchTab("aspAvatar");
}

// Add preview color names and bind the avatar controls
function setupAvatarControls() {
    // Slot a color-name strip above the pose row showing the active avatar and background colors
    $aspColorNames = $(/*html*/`
        <div id="aspColorNames">
            <div class="asp-color-names-row">
                <span class="asp-color-names-label">Avatar:</span>
                <span class="asp-color-names-value" data-asp-target="avatar">—</span>
            </div>
            <div class="asp-color-names-row">
                <span class="asp-color-names-label">Background:</span>
                <span class="asp-color-names-value" data-asp-target="background">—</span>
            </div>
        </div>
    `).insertBefore("#swRightColumnBonusContainer");

    updateAspColorNames();

    $("#aspRandomizeOptionsToggle").on("click", () => {
        $("#aspRandomizeOptionsPanel").slideToggle(100, () => {
            const open = $("#aspRandomizeOptionsPanel").is(":visible");
            $("#aspRandomizeOptionsCaret").removeClass("fa-caret-down fa-caret-up").addClass(open ? "fa-caret-up" : "fa-caret-down");
        });
    });
    $("#aspRandomizeButton").on("click", () => randomizeSelectedParts());
    $("#aspGoToAvatarBtn").on("click", () => {
        const ad = storeWindow.avatarColumn.currentAvatar;
        if (!ad) return;
        const av = storeWindow.getAvatarFromAvatarId(ad.avatarId);
        if (av) openOutfitInStore(av.parentCharacter, av);
    });
    $("#aspGoToBackgroundBtn").on("click", () => {
        const bg = storeWindow.avatarColumn.currentBackground;
        if (!bg) return;
        // Unique backgrounds aren't owned by a character; toggle background-select mode where they live
        if (bg.backgroundUniqueId) {
            if (!storeWindow.inBackgroundMode) storeWindow.toggleBackgroundSelect();
            return;
        }
        const av = storeWindow.getAvatarFromAvatarId(bg.avatarId);
        if (av) openOutfitInStore(av.parentCharacter, av);
    });
}

// Refresh script state when AMQ changes the preview, content, or native filters
function installStoreHooks() {
    const origDisplayAvatar = StoreAvatarColumn.prototype.displayAvatar;
    StoreAvatarColumn.prototype.displayAvatar = function () {
        origDisplayAvatar.apply(this, arguments);
        updateAspColorNames();
    };
    const origDisplayBackground = StoreAvatarColumn.prototype.displayBackground;
    StoreAvatarColumn.prototype.displayBackground = function () {
        origDisplayBackground.apply(this, arguments);
        updateAspColorNames();
    };

    // Show event-locked colors in the color grid (client filters them out of displayContent)
    // When hideFilteredAvatars is on, StoreMainContainer.displayContent drops non-matching tiles
    StoreAvatar.prototype.displayColors = function () {
        this.mainContainer.displayContent(this.colors);
        if (!this.colorsLoaded) {
            this.colors.forEach((color) => color.tile.imagePreload.lazyLoadEvent());
            this.colorsLoaded = true;
        }
        this.iconSelected = true;
        this.parentCharacter.active = false;
    };

    const origDisplayContent = StoreMainContainer.prototype.displayContent;
    StoreMainContainer.prototype.displayContent = function (contentList) {
        if (hideFilteredAvatars && contentList?.length) {
            const sample = contentList[0];
            if (sample instanceof StoreColor) {
                contentList = contentList.filter((c) => c.inFilter);
            }
            else if (sample instanceof StoreAvatar) {
                contentList = contentList.filter((a) => a.inFilter);
            }
        }
        return origDisplayContent.call(this, contentList);
    };

    const origFilterChangeEvent = storeWindow.filterChangeEvent.bind(storeWindow);
    storeWindow.filterChangeEvent = function () {
        if (!legacyAvatarStoreFilters) {
            applyAspStoreTopFilters();
            return;
        }

        origFilterChangeEvent();
        if (hideFilteredAvatars) refreshAspStoreGridForFilterHide();
        applyAvatarSearchFilter();
    };
}

// Bind search, outfit navigation, and bulk purchase controls
function setupSearch() {
    $("#aspBuyAllBtn").on("click", () => {
        bulkBuy(storeWindow.mainContainer.currentContent);
    });

    // Setup avatar search filter
    $searchInput.on("input", applyAvatarSearchFilter);
    $("#aspSearchPrevBtn").on("click", () => navigateOutfitPage(-1));
    $("#aspSearchNextBtn").on("click", () => navigateOutfitPage(1));
    $searchInput.on("keydown", (e) => {
        if (e.key === "Enter") {
            e.preventDefault();
            navigateOutfitPage(e.shiftKey ? -1 : 1);
        }
    });
    storeWindow.mainContainer.addContentChangeListener(() => {
        setTimeout(() => {
            applyAvatarSearchFilter();
            refreshWishlistTileButtons();
        }, 0);
    });
}

// Bind wishlist sorting and item actions
function setupWishlist() {
    buildAspStoreColorCatalogRankMap();
    syncWishlistSortUi();
    renderWishlist();
    $("#aspWishlistSortMode").on("change", function () {
        wishlistSort = { ...wishlistSort, mode: this.value };
        if (!["catalog", "alpha", "tier"].includes(wishlistSort.mode)) wishlistSort.mode = "catalog";
        saveSettings();
        renderWishlist();
    });
    $("#aspWishlistSortDir").on("click", () => {
        wishlistSort = { ...wishlistSort, ascending: !wishlistSort.ascending };
        saveSettings();
        syncWishlistSortUi();
        renderWishlist();
    });
    $("#aspWishlistList").on("click", ".asp-wishlist-row-head.clickAble", function () {
        const $row = $(this).closest(".asp-wishlist-row");
        const avatarId = Number($row.data("avatar-id"));
        const colorId = Number($row.data("color-id"));
        openWishlistSkinInStore(avatarId, colorId);
    });
    $("#aspWishlistList").on("click", ".asp-wishlist-buy", function (e) {
        const $row = $(this).closest(".asp-wishlist-row");
        const avatarId = Number($row.data("avatar-id"));
        const colorId = Number($row.data("color-id"));
        buyWishlistSkin(avatarId, colorId);
    });
    $("#aspWishlistList").on("click", ".asp-wishlist-remove", function (e) {
        const $row = $(this).closest(".asp-wishlist-row");
        const avatarId = Number($row.data("avatar-id"));
        const colorId = Number($row.data("color-id"));
        const index = wishlistIndexOf(avatarId, colorId);
        if (index >= 0) {
            wishlist.splice(index, 1);
            saveSettings();
            removeWishlistRowInDom(avatarId, colorId);
            refreshWishlistTileButtons();
        }
    });
}

// Bind store preferences, backup controls, hotkeys, and debug logging
function setupSettings() {
    addHoverHelp($("#aspCssSettingsInfo"), {
        delay: { show: 100, hide: 0 },
        placement: "auto",
        container: "#swRightColumn",
        html: true,
        content:
            `<p>Use valid CSS <strong>length</strong> values with a unit. For example:</p>` +
            `<ul><li>Avatar tile width: <code>200px</code></li><li>Avatar tile gap: <code>20px</code></li></ul>`,
    });
    bindTileDimension("#aspAvatarTileWidth", "avatarTileWidth", avatarTileWidth, (value) => { avatarTileWidth = value; });
    bindTileDimension("#aspAvatarTileGap", "avatarTileGap", avatarTileGap, (value) => { avatarTileGap = value; });
    $("#aspAvatarInfoLogging")
        .prop("checked", avatarInfoLogging)
        .on("change", function () {
            avatarInfoLogging = this.checked;
            saveSettings();
        });
    $("#aspDisableBulkBuy")
        .prop("checked", disableBulkBuy)
        .on("change", function () {
            disableBulkBuy = this.checked;
            saveSettings();
        });
    $("#aspLegacyFiltersToggle")
        .prop("checked", legacyAvatarStoreFilters)
        .on("change", function () {
            legacyAvatarStoreFilters = this.checked;
            saveSettings();
            applyAspStoreTopPanelsMode();
        });
    $("#aspHideFilteredAvatars")
        .prop("checked", hideFilteredAvatars)
        .on("change", function () {
            hideFilteredAvatars = this.checked;
            saveSettings();
            refreshAspStoreGridForFilterHide();
        });
    $("#aspSettingsExport").on("click", () => {
        exportAvatarStorePlusData();
    });
    $("#aspSettingsImport").on("click", () => {
        $("#aspSettingsImportFile").click();
    });
    $("#aspSettingsImportFile").on("change", importAvatarStorePlusData);

    // Setup click on store tiles to log info when enabled
    $("#swContentAvatarContainer").on("click", ".swAvatarTile", function () {
        if (!avatarInfoLogging) return;
        const model = resolveStoreModelFromAvatarTile($(this));
        if (!model) return;
        const avatarName = model.avatar?.avatarName;
        const outfitName = model.avatar?.outfitName;
        const colorName = model.name;
        const typeName = model.typeName;
        const characterId = model.avatar?.parentCharacter?.characterId;
        const avatarId = model.avatar?.avatarId;
        const outfitId = model.avatar?.outfitId;
        const colorId = model.colorId;
        const backgroundId = model.backgroundId;
        const title = `${avatarName} · ${outfitName} · ${colorName} · ${typeName}`;
        const ids = `characterId: ${characterId}, avatarId: ${avatarId}, outfitId: ${outfitId}, colorId: ${colorId}, backgroundId: ${backgroundId}`;
        console.log(title + "\n" + ids + "\n", model);
    });

    hotkeyController.renderTable(document.querySelector("#aspHotkeyTable tbody"));

    hotkeyController.start();
}

// Switches filter headers and applies the filters that are now visible
function applyAspStoreTopPanelsMode() {
    $legacyFilters.toggle(legacyAvatarStoreFilters);
    $modernFilters.toggle(!legacyAvatarStoreFilters);
    storeWindow.filterChangeEvent();
}

// Reads the current filter UI state from the ASP top-level filters
function readAspStoreTopFilterState() {
    const axisValue = (axis) =>
        $modernFilters.find(`.asp-stf-row[data-asp-stf-axis="${axis}"] .asp-stf-seg.active`).attr("data-asp-stf-value") || "all";
    const tiers = new Set();
    $modernFilters.find('.asp-stf-row[data-asp-stf-axis="costTier"] .asp-stf-tier.active').each(function () {
        tiers.add(Number($(this).attr("data-asp-tier")));
    });
    return {
        ownership: axisValue("ownership"),
        release: axisValue("release"),
        rotation: axisValue("rotation"),
        costTiers: tiers,
    };
}

/**
 * Returns whether this store color matches the current ASP top-level filters
 * @param {object} c - StoreColor to test
 * @param {object} s - Filter state object as returned by readAspStoreTopFilterState
 */
function storeColorMatchesAspTopFilters(c, s) {
    const a = c.avatar;
    if (!a) return false;
    if (s.ownership === "unlocked" && !c.unlocked) return false;
    if (s.ownership === "locked" && c.unlocked) return false;
    if (s.release === "available" && (!c.active || !a.active)) return false;
    if (s.release === "unavailable" && c.active && a.active) return false;
    if (s.rotation === "limited" && !c.limited && !a.limited) return false;
    if (s.rotation === "permanent" && (c.limited || a.limited)) return false;
    const bucket = storeColorTierBucket(c);
    if (s.costTiers.size === 0) return false;
    if (s.costTiers.size < 6 && !s.costTiers.has(bucket)) return false;
    return true;
}

/**
 * Refreshes the #aspColorNames strip from `storeWindow.avatarColumn`. Avatar color comes straight
 * off `currentAvatar.colorName` (StoreColor.fullDescription includes it). Background color is more
 * involved: normal `backgroundDescription` from StoreColor carries `avatarId/colorId` but no name,
 * so we resolve through the catalog. Unique backgrounds have their own `name`
 */
function updateAspColorNames() {
    const a = storeWindow.avatarColumn.currentAvatar;
    const b = storeWindow.avatarColumn.currentBackground;
    const avatarText = a?.colorName ? capitalizeMajorWords(a.colorName).trim() : "—";
    let bgText = "—";
    if (b) {
        if (b.backgroundUniqueId != null) {
            bgText = b.name ?? b.backgroundName ?? "—";
        }
        else if (b.avatarId != null && b.colorId != null) {
            const av = storeWindow.getAvatarFromAvatarId(b.avatarId);
            const c = av?.colorMap[b.colorId];
            if (c?.name) {
                bgText = capitalizeMajorWords(c.name);
                // When the background's source outfit differs from the worn avatar, surface it in
                // parentheses (e.g. "Red (Winter Hibiki)"). Standard outfits collapse to just the avatar
                if (a && a.avatarId !== b.avatarId) {
                    bgText += av.outfitName === "Standard"
                        ? ` (${av.avatarName})`
                        : ` (${av.outfitName} ${av.avatarName})`;
                }
            }
        }
    }
    $aspColorNames.find("[data-asp-target='avatar']").text(avatarText);
    $aspColorNames.find("[data-asp-target='background']").text(bgText);
}

// Sets StoreColor/StoreAvatar/StoreCharacter inFilter (drives client storeFade on tiles/top icons)
function applyAspStoreTopFilters() {
    if (legacyAvatarStoreFilters) return;
    const state = readAspStoreTopFilterState();
    let matchCount = 0;
    for (const character of storeWindow.topBar.characters) {
        let anyAvatarIn = false;
        for (const avatar of character.avatars) {
            let anyColorGateChanged = false;
            let anyColorIn = false;
            for (const color of avatar.colors) {
                const next = storeColorMatchesAspTopFilters(color, state);
                if (next) {
                    matchCount++;
                    anyColorIn = true;
                }
                if (next !== color.inFilter) {
                    color.inFilter = next;
                    anyColorGateChanged = true;
                }
            }
            if (anyColorGateChanged) avatar.sortColors();
            if (anyColorIn !== avatar.inFilter) avatar.inFilter = anyColorIn;
            if (anyColorIn) anyAvatarIn = true;
        }
        // StoreCharacter.inFilter has no getter
        character.inFilter = anyAvatarIn;
    }
    $("#aspStfFilterCount").text(matchCount).attr("title", `${matchCount} skins match the current filters`);
    if (hideFilteredAvatars) refreshAspStoreGridForFilterHide();
    applyAvatarSearchFilter();
}

/**
 * Re-renders the open outfit/color grid so hide-vs-dim matches current inFilter flags
 * No-op when the main pane is not showing StoreAvatar or StoreColor tiles
 * If the grid was emptied by a filter with no matches, recovers from the current selection
 */
function refreshAspStoreGridForFilterHide() {
    const content = storeWindow.mainContainer.currentContent;
    if (content.length) {
        const sample = content[0];
        if (sample instanceof StoreColor) {
            sample.avatar.displayColors();
            kickStoreLazyLoadsAfterLayout();
            return;
        }
        if (sample instanceof StoreAvatar) {
            storeWindow.mainContainer.displayContent(sample.parentCharacter.avatars);
            kickStoreLazyLoadsAfterLayout();
            return;
        }
        return;
    }
    for (const character of storeWindow.topBar.characters) {
        const selectedAvatar = character.avatars.find((a) => a.iconSelected);
        if (selectedAvatar) {
            selectedAvatar.displayColors();
            kickStoreLazyLoadsAfterLayout();
            return;
        }
    }
    const selectedIcon = storeWindow.topBar.selectedCategory;
    if (!selectedIcon) return;
    const character = storeWindow.topBar.characters.find((c) => c.topIcon === selectedIcon);
    if (!character) return;
    storeWindow.mainContainer.displayContent(character.avatars);
    kickStoreLazyLoadsAfterLayout();
}

// Trims and lowercases user text for search and filter matching
function normalizeSearchQuery(raw) {
    return String(raw ?? "").trim().toLowerCase();
}

// Search the rendered text and stable classes of non-skin tiles
function tileSearchHaystack($tile) {
    const classes = [...$tile[0].classList].filter((name) => name !== "asp-search-hidden");
    return (`${$tile.text()} ${classes.join(" ")}`)
        .toLowerCase()
        .replace(/\s+/g, " ");
}

// Data-only match for counting the full catalog (mirrors tile classes + names; no DOM)
function storeColorSearchHaystack(c) {
    const a = c.avatar;
    const parts = [
        c.name,
        a.avatarName,
        a.outfitName,
        a.optionName,
        c.typeName,
        a.world,
        a.artist,
        a.badgeName,
        c.sizeModifierClass,
    ];
    return parts
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .replace(/\s+/g, " ");
}

// Match an eligible skin against the same query in the grid, catalog, and checkout
function storeColorMatchesSearch(color, query) {
    return color.inFilter && (!query || storeColorSearchHaystack(color).includes(query));
}

// Collect matching skin and outfit counts in a single catalog pass
function readCatalogSearch(query) {
    const pages = [];
    let matchCount = 0;
    for (const character of storeWindow.topBar.characters) {
        for (const avatar of character.avatars) {
            if (!avatar.inFilter) continue;
            let matches = 0;
            for (const color of avatar.colors) {
                if (storeColorMatchesSearch(color, query)) matches++;
            }
            matchCount += matches;
            if (!query || matches) pages.push({ character, avatar });
        }
    }
    return { pages, matchCount };
}

// Opens the character and drills into this outfit’s color grid (not the main outfit preview page)
function openOutfitInStore(character, storeAvatar, scroll) {
    storeWindow.topBar.handleCategorySelected(character.topIcon, true);
    character.topIcon.open = true;
    character.intPreviewTiles();
    storeAvatar.displayColors();
    storeWindow.topBar.updateLayout();
    if (scroll) {
        const el = storeAvatar.$topIcon[0];
        el.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    }
    kickStoreLazyLoadsAfterLayout();
}

/**
 * Store skin tiles lazy-load images when Perfect Scrollbar scroll events fire (`ps-scroll-y`) or via a
 * manual `lazyLoadEvent`. After swapping grid content `handleRemoved` cancels handlers, but if the outfit
 * was opened before (`colorsLoaded`) the client does not always call `lazyLoadEvent()` again — tiles stay
 * on the spinner until a real wheel scroll fires. Refresh layout and re-trigger loads for visible colors
 */
function kickStoreLazyLoadsAfterLayout() {
    const mc = storeWindow.mainContainer;
    if (!mc.currentContent.length) return;
    const run = () => {
        mc.updateScroll();
        for (const entry of mc.currentContent) {
            entry.tile?.imagePreload?.lazyLoadEvent?.();
        }
        mc.$mainContainer.trigger("ps-scroll-y");
    };
    requestAnimationFrame(() => requestAnimationFrame(run));
}

// Prev/next: opens another outfit’s color grid (filtered by search if active) and reapplies the search filter
function navigateOutfitPage(delta) {
    const { pages } = readCatalogSearch(normalizeSearchQuery($searchInput.val()));
    if (!pages.length) return;
    const index = pages.findIndex((p) => p.avatar.$topIcon?.hasClass?.("selected"));
    if (index < 0) {
        const p = delta > 0 ? pages[0] : pages[pages.length - 1];
        openOutfitInStore(p.character, p.avatar);
    } else {
        const nextIdx = (index + delta + pages.length) % pages.length;
        const { character, avatar } = pages[nextIdx];
        openOutfitInStore(character, avatar);
    }
    setTimeout(() => {
        applyAvatarSearchFilter();
        kickStoreLazyLoadsAfterLayout();
    }, 0);
}

// `StoreColor` (skin color swatch) in model form — not preview/outfit, not background mode
function isAvatarSkinColorRow(model) {
    if (!model || model.colorId == null || !model.avatar) return false;
    if (storeWindow.inBackgroundMode) return false;
    return true;
}

// Toggle one wishlist entry and update its row and tile button
function toggleWishlistSkin(model) {
    const entry = { avatarId: model.avatar.avatarId, colorId: model.colorId };
    const index = wishlistIndexOf(entry.avatarId, entry.colorId);
    if (index >= 0) {
        wishlist.splice(index, 1);
        removeWishlistRowInDom(entry.avatarId, entry.colorId);
    }
    else {
        wishlist.push(entry);
        insertWishlistRowAtSortedPosition(entry.avatarId, entry.colorId);
    }
    saveSettings();
    refreshWishlistTileButtons();
}

// Inject or update hearts on avatar color tiles
function refreshWishlistTileButtons() {
    $("#swContentAvatarContainer .swAvatarTile").each(function () {
        const $tile = $(this);
        let $button = $tile.find(".asp-tile-wishlist-btn");
        const model = resolveStoreModelFromAvatarTile($tile);
        if (!$tile.hasClass("avatarTile") || $tile.hasClass("emoteLayout") || $tile.hasClass("previewTile") || !isAvatarSkinColorRow(model)) {
            $tile.removeClass("asp-resonance-target-tile");
            $button.remove();
            return;
        }
        $tile.toggleClass("asp-resonance-target-tile", isResonanceTarget(model.avatar.avatarId, model.colorId));

        if (!$button.length) {
            $button = $(/*html*/`
                <button type="button" class="asp-tile-wishlist-btn clickAble">
                    <i class="fa fa-heart" aria-hidden="true"></i>
                </button>
            `);
            $button.on("click", (event) => {
                event.stopPropagation();
                toggleWishlistSkin(model);
            });
            $tile.append($button);
        }

        const on = wishlistIndexOf(model.avatar.avatarId, model.colorId) >= 0;
        $button.toggleClass("wishlisted", on).attr("title", on ? "Remove from wishlist" : "Add to wishlist");
    });
}

// Returns the StoreColor object for an avatar+colorId from the live store catalog, or null if missing
function findStoreColorInCatalog(avatarId, colorId) {
    avatarId = Number(avatarId);
    colorId = Number(colorId);
    if (isNaN(avatarId) || isNaN(colorId)) return null;
    const avatar = storeWindow.getAvatarFromAvatarId(avatarId);
    return avatar?.colorMap[colorId] ?? null;
}

// Returns a string explaining why a skin can't be bought, or empty string if purchasable
function wishlistBuyBlockReason(color) {
    if (!color?.avatar) return "Skin not in catalog";
    if (color.unlocked) return "Already owned";
    if (!color.active || !color.avatar.active) return "Unavailable in store";
    return "";
}

// Refresh wishlist buy buttons after AMQ changes skin ownership
function syncWishlistBuyButtons() {
    $wishlist.find(".asp-wishlist-row").each(function () {
        const $row = $(this);
        const avatarId = Number($row.data("avatar-id"));
        const colorId = Number($row.data("color-id"));
        updateWishlistBuyButton($row, findStoreColorInCatalog(avatarId, colorId));
    });
}

// Disable a row's buy button when the skin cannot be bought
function updateWishlistBuyButton($row, color) {
    const reason = wishlistBuyBlockReason(color);
    $row.find(".asp-wishlist-buy").prop("disabled", Boolean(reason)).attr("title", reason || "Buy this skin");
}

// Array index in `wishlist` for a skin, or -1 if not saved
function wishlistIndexOf(avatarId, colorId) {
    return wishlist.findIndex((e) => e.avatarId === avatarId && e.colorId === colorId);
}

// Programmatically opens that outfit’s color list in the game store (no tab or scroll change from script)
function openWishlistSkinInStore(avatarId, colorId) {
    const storeColor = findStoreColorInCatalog(avatarId, colorId);
    if (!storeColor) return;
    const avatar = storeColor.avatar;
    const parent = avatar.parentCharacter;
    openOutfitInStore(parent, avatar);
}

function avatarHeadUrl(a, colorName) {
    if (!a) return "";
    return cdnFormater.newAvatarHeadSrc(
        a.avatarName,
        a.outfitName,
        a.optionName,
        a.optionActive !== false,
        colorName ?? a.defaultColorName
    );
}

// Build the charge lines shared by wishlist checkout and bulk purchase estimates
function getAvatarUnlockPriceItems(color, outfitUnlocked = color.avatar.unlocked) {
    const avatar = color.avatar;
    const priceItems = [];
    if (!outfitUnlocked && (avatar.ticketTier || !color.ticketTier)) {
        priceItems.push({
            name: localizationHandler.translate("avatar_window.unlock_checkout.skin_entry", { name: capitalizeMajorWords(avatar.defaultColorName) }),
            notePrice: avatar.notePrice,
            realMoneyPrice: avatar.realMoneyPrice,
            patreonTierToUnlock: avatar.patreonTierToUnlock,
            rhythmPrice: TICKET_TIER_RHYTHM_PRICES[avatar.ticketTier],
        });
    }
    if (outfitUnlocked || !color.defaultColor) {
        priceItems.push({
            name: localizationHandler.translate("avatar_window.unlock_checkout.version_entry", { name: capitalizeMajorWords(color.name) }),
            notePrice: color.colorPrice,
            rhythmPrice: TICKET_TIER_RHYTHM_PRICES[color.ticketTier],
        });
    }
    return priceItems;
}

// Show AMQ's regular checkout for a wishlist skin
function buyWishlistSkin(avatarId, colorId) {
    const color = findStoreColorInCatalog(avatarId, colorId);
    const reason = wishlistBuyBlockReason(color);
    if (reason) {
        Swal.fire({ title: reason, icon: "info" });
        return;
    }

    const priceItems = [{
        name: color.avatar.outfitName + " " + color.avatar.avatarName,
        hidePrice: true,
        bold: true,
    }, ...getAvatarUnlockPriceItems(color)];
    storePriceModal.showAvatar(priceItems, avatarId, colorId);
}

/**
 * Given a StoreColor, returns the label strings for the wishlist row: outfit + avatar name, and color name
 * @param {StoreColor} c
 */
function wishlistSkinStringsFromColor(c) {
    const avatarName = c?.avatar?.avatarName;
    const outfitName = c?.avatar?.outfitName;
    const nameText = outfitName === "Standard" ? avatarName : `${outfitName} ${avatarName}`;
    const colorText = capitalizeMajorWords(c?.name ?? "");
    return { nameText, colorText };
}

/**
 * Returns the HTML string for a wishlist row
 * @param {number} avatarId
 * @param {number} colorId
 * @returns {string}
 */
function wishlistRowHtmlFromIds(avatarId, colorId) {
    const c = findStoreColorInCatalog(avatarId, colorId);
    const { nameText, colorText } = c ? wishlistSkinStringsFromColor(c) : { nameText: "Skin not in catalog", colorText: "" };
    const k = `${avatarId}:${colorId}`; // unique key for the wishlist row
    // Mount the head after insertion so animated skins can use AvatarHeadDisplayHandler
    return /*html*/`
        <div class="asp-wishlist-row" data-wishlist-key="${k}" data-avatar-id="${avatarId}" data-color-id="${colorId}">
            <div class="asp-wishlist-row-head"></div>
            <div class="asp-wishlist-row-text">
                <span class="asp-wishlist-name" title="Outfit + avatar">${escapeHtml(nameText)}</span>
                <span class="asp-wishlist-color-wrap" title="Color">
                    ${wishlistTierIconHtml(c)}<span class="asp-wishlist-color">${escapeHtml(colorText)}</span>
                </span>
            </div>
            <div class="asp-wishlist-row-actions" role="group">
                <button type="button" class="btn btn-default asp-wishlist-action-btn asp-wishlist-buy">
                    <i class="fa fa-shopping-cart" aria-hidden="true"></i>
                </button>
                <button type="button" class="btn btn-default asp-wishlist-action-btn asp-wishlist-remove" title="Remove from wishlist">
                    <i class="fa fa-trash" aria-hidden="true"></i>
                </button>
            </div>
        </div>
    `;
}

// Locate the row element for a given entry (used by attach/detach helpers)
function findWishlistRow(avatarId, colorId) {
    return $wishlist.find(`.asp-wishlist-row[data-avatar-id="${avatarId}"][data-color-id="${colorId}"]`);
}

// Full "skin + color" label for wishlist sorting (e.g. "Winter Hibiki Red")
function getWishlistAlphaSortKey(entry) {
    const c = findStoreColorInCatalog(entry.avatarId, entry.colorId);
    const { nameText, colorText } = wishlistSkinStringsFromColor(c);
    return `${nameText} ${colorText}`.trim();
}

// Populates aspStoreColorCatalogRankMap with color catalog order for quick lookup
function buildAspStoreColorCatalogRankMap() {
    let i = 0;
    for (const character of storeWindow.topBar.characters) {
        for (const avatar of character.avatars) {
            const id = avatar.avatarId;
            for (const c of avatar.colors) {
                aspStoreColorCatalogRankMap.set(`${id}:${c.colorId}`, i++);
            }
        }
    }
}

// In-catalog rows before missing; rank order respects `ascending`
function wishlistCompareCatalogRank(a, b, ascending) {
    const keyA = `${a.avatarId}:${a.colorId}`;
    const keyB = `${b.avatarId}:${b.colorId}`;
    const aIn = aspStoreColorCatalogRankMap.has(keyA);
    const bIn = aspStoreColorCatalogRankMap.has(keyB);
    if (aIn !== bIn) return aIn ? -1 : 1;
    if (!aIn) return 0;
    const ra = aspStoreColorCatalogRankMap.get(keyA);
    const rb = aspStoreColorCatalogRankMap.get(keyB);
    if (ra !== rb) return ascending ? ra - rb : rb - ra;
    return 0;
}

// Compare two wishlist entries for sorting
function compareWishlistEntries(a, b) {
    const { mode, ascending } = wishlistSort;
    const dir = ascending ? 1 : -1;
    if (mode === "alpha") {
        const alphaCmp = getWishlistAlphaSortKey(a).localeCompare(getWishlistAlphaSortKey(b), undefined, { sensitivity: "base" });
        if (alphaCmp !== 0) return alphaCmp * dir;
        if (a.avatarId !== b.avatarId) return (a.avatarId - b.avatarId) * dir;
        return (a.colorId - b.colorId) * dir;
    }
    if (mode === "tier") {
        const ca = findStoreColorInCatalog(a.avatarId, a.colorId);
        const cb = findStoreColorInCatalog(b.avatarId, b.colorId);
        const ta = storeColorTierBucket(ca);
        const tb = storeColorTierBucket(cb);
        if (ta !== tb) return (ta - tb) * dir;
        return wishlistCompareCatalogRank(a, b, ascending);
    }
    const rankCmp = wishlistCompareCatalogRank(a, b, ascending);
    if (rankCmp !== 0) return rankCmp;
    const alphaCmp = getWishlistAlphaSortKey(a).localeCompare(getWishlistAlphaSortKey(b), undefined, { sensitivity: "base" });
    if (alphaCmp !== 0) return alphaCmp;
    if (a.avatarId !== b.avatarId) return a.avatarId - b.avatarId;
    return a.colorId - b.colorId;
}

// Syncs the wishlist sort UI with the current sort settings
function syncWishlistSortUi() {
    $("#aspWishlistSortMode").val(wishlistSort.mode);
    const $btn = $("#aspWishlistSortDir");
    const asc = wishlistSort.ascending;
    $btn.attr("title", asc ? "Ascending (click for descending)" : "Descending (click for ascending)");
    $btn.find("i").toggleClass("fa-sort-amount-asc", asc).toggleClass("fa-sort-amount-desc", !asc);
}

/**
 * Initialize the actions and fill a row's head mount with a spine canvas or a static
 * head image otherwise. The static path mirrors the client's quiz/nexus pattern
 * (`animated ? animatedHeadColorName : name`) rather than calling `StoreColor.getAvatarHeadSrc`,
 * which unconditionally prefers `animatedHeadColorName` and therefore returns the default-color
 * head URL for any static color that has the field populated
 * Spines pause when the wishlist tab isn't currently selected (resumed by switchTab)
 */
function initializeWishlistRow($row, c) {
    updateWishlistBuyButton($row, c);
    const $head = $row.find(".asp-wishlist-row-head");
    if (!c?.avatar) {
        $head.removeClass("clickAble").addClass("asp-wishlist-row-head--empty").attr("title", "Skin not in catalog").html('<i class="fa fa-user" aria-hidden="true"></i>');
        return;
    }
    $head.removeClass("asp-wishlist-row-head--empty").attr("title", "Open this skin in the store").addClass("clickAble");
    const a = c.avatar;
    const handler = new AvatarHeadDisplayHandler($head);
    if (c.animated && webGlEnabled()) {
        const jsonSrc = cdnFormater.newAnimatedAvatarJsonSrc(a.avatarName, a.outfitName);
        const atlasSrc = cdnFormater.newAnimatedAvatarAtlasSrc(a.avatarName, a.outfitName);
        handler.displayAvatarAnimated(jsonSrc, atlasSrc, true, null, null, true);
    } else {
        const colorName = c.animated ? c.animatedHeadColorName : c.name;
        const src = cdnFormater.newAvatarHeadSrc(a.avatarName, a.outfitName, a.optionName, true, colorName);
        const srcSet = cdnFormater.newAvatarHeadSrcSet(a.avatarName, a.outfitName, a.optionName, true, colorName);
        handler.displayAvatarImage(src, srcSet, { triggerLoad: true, defaultSizes: "40px" });
    }
    $row.data("aspHeadHandler", handler);
    if (!$("#aspWishlistTab").hasClass("selected")) {
        handler.handleDetatched();
    }
}

// Tear down a row's head handler (destroys the spine animator if any). Safe to call on rows that never had one
function detachWishlistRowHead($row) {
    const handler = $row.data("aspHeadHandler");
    if (!handler) return;
    handler.handleRemoved();
    $row.removeData("aspHeadHandler");
}

// Removes one wishlist row from the DOM, or restores the empty placeholder when the last row is removed
function removeWishlistRowInDom(avatarId, colorId) {
    const $row = findWishlistRow(avatarId, colorId);
    detachWishlistRowHead($row);
    $row.remove();
    if ($wishlist.find(".asp-wishlist-row").length === 0) {
        $wishlist.html(WISHLIST_EMPTY_HTML);
    }
}

// Inserts one row in DOM order matching the current sort
function insertWishlistRowAtSortedPosition(avatarId, colorId) {
    const html = wishlistRowHtmlFromIds(avatarId, colorId);
    const color = findStoreColorInCatalog(avatarId, colorId);
    if ($wishlist.find(".asp-wishlist-empty").length) {
        $wishlist.html(html);
        initializeWishlistRow(findWishlistRow(avatarId, colorId), color);
        return;
    }
    const sorted = wishlist.slice().sort(compareWishlistEntries);
    const idx = sorted.findIndex((e) => e.avatarId === avatarId && e.colorId === colorId);
    const next = sorted[idx + 1];
    const $newRow = $(html);
    if (!next) {
        $wishlist.append($newRow);
    } else {
        $newRow.insertBefore(findWishlistRow(next.avatarId, next.colorId));
    }
    initializeWishlistRow(findWishlistRow(avatarId, colorId), color);
}

// Rebuilds the full wishlist panel from `wishlist` (used on load, sort changes, import; remove uses incremental DOM)
function renderWishlist() {
    $wishlist.find(".asp-wishlist-row").each(function () {
        detachWishlistRowHead($(this));
    });
    if (!wishlist.length) {
        $wishlist.html(WISHLIST_EMPTY_HTML);
        refreshWishlistTileButtons();
        return;
    }
    const sorted = wishlist.slice().sort(compareWishlistEntries);
    $wishlist.html(sorted.map((entry) => wishlistRowHtmlFromIds(entry.avatarId, entry.colorId)).join(""));
    for (const entry of sorted) {
        initializeWishlistRow(findWishlistRow(entry.avatarId, entry.colorId), findStoreColorInCatalog(entry.avatarId, entry.colorId));
    }
    refreshWishlistTileButtons();
}

// Add estimates below AMQ's progress bar and keep the ticket roller in sync
function setupResonance() {
    const resonance = storeWindow.resonanceSystem;
    const rollSelector = storeWindow.topBar.tickets.rollSelector;
    const $panel = $(/*html*/`
        <div id="aspResonanceEstimate">
            <div class="asp-resonance-header">
                <div>
                    <div class="asp-resonance-status"></div>
                    <div class="asp-resonance-color"></div>
                </div>
                <button type="button" id="aspViewResonanceTarget" hidden>View skin</button>
            </div>
            <div class="asp-resonance-plans" hidden>
                <div class="asp-resonance-plan asp-resonance-regular">
                    <span>Regular rolls</span>
                    <strong class="asp-resonance-cost"></strong>
                    <span class="asp-resonance-affordability"></span>
                </div>
                <div class="asp-resonance-plan asp-resonance-boosted" hidden>
                    <span class="asp-resonance-token-use"></span>
                    <strong class="asp-resonance-cost"></strong>
                    <span class="asp-resonance-affordability"></span>
                </div>
            </div>
        </div>
    `).insertAfter("#swResonanceProgressBarContainer");

    const targetPoints = document.querySelector("#swResonancePointTarget");
    const refreshRollPreview = setupResonanceRollPreview(rollSelector);

    $panel.find("#aspViewResonanceTarget").on("click", () => {
        const { color } = readResonanceTarget(rollSelector.targetSelector);
        if (color) openResonanceSkin(color);
    });

    let lastPanelState;
    const refresh = () => {
        const target = readResonanceTarget(rollSelector.targetSelector);
        refreshRollPreview(target);
        const goal = Number(targetPoints.textContent);
        const panelState = [resonance.targetAvatarId, resonance.targetColorId, target.active, resonance.currentPoints,
            goal, xpBar.currentTicketCount, xpBar.level, storeWindow.avatarTokens,
            target.matchingPools.length > 0].join("|");
        if (panelState === lastPanelState) return;
        lastPanelState = panelState;
        renderResonancePanel($panel, target, goal, rollSelector);
        resonance.$mainInfoContainer.perfectScrollbar("update");
    };

    // The wallet updates after the roll animation. The roller updates its own selection and price
    const observer = new MutationObserver(refresh);
    const readouts = document.querySelectorAll(
        "#swResonancePointCurrent, #swResonancePointTarget, #currencyTicketText, #sAvatarTokenText, #xpLevelContainer .levelText, " +
        "#swTicketAvatarLockingPromoContainerTargetName, #swTicketExecutePrice"
    );
    for (const readout of readouts) {
        observer.observe(readout, { childList: true, characterData: true, subtree: true });
    }
    observer.observe(rollSelector.targetSelector.$targetDisplay[0], { attributes: true, attributeFilter: ["class"] });
    for (const event of ["set resonance target", "ticket roll result"]) {
        bindGameListener(event, () => {
            refresh();
            refreshWishlistTileButtons();
        }, { afterClient: true });
    }
    refresh();
}

// Resolve the active skin and the token pools that can award its bonus
function readResonanceTarget(targetSelector) {
    const resonance = storeWindow.resonanceSystem;
    const color = resonance.gotTarget ? findStoreColorInCatalog(resonance.targetAvatarId, resonance.targetColorId) : null;
    const active = Boolean(color?.active && color.avatar.active);
    const matchingPools = active ? targetSelector.rollTargets.filter(pool => resonance.checkRollTargetIsTarget(pool.id)) : [];
    return { color, active, matchingPools };
}

// Compare ticket costs for regular rolls and rolls using matching tokens
function renderResonancePanel($panel, target, goal, rollSelector) {
    const resonance = storeWindow.resonanceSystem;
    const { color, active, matchingPools } = target;
    $panel.find(".asp-resonance-color").text(capitalizeMajorWords(color?.name ?? ""));
    $panel.find("#aspViewResonanceTarget").prop("hidden", !color);

    const pointsLeft = goal - resonance.currentPoints;
    const status = describeResonanceTarget(target, goal);
    $panel.find(".asp-resonance-status").text(status);
    const showPlans = active && goal > 0 && pointsLeft > 0;
    $panel.find(".asp-resonance-plans").prop("hidden", !showPlans);
    if (!showPlans) return;

    const { ONE_ROLL_PRICE: ticketCost, ONE_ROLL_TOKEN_PRICE: tokenCost } = rollSelector;
    renderResonancePlan($panel.find(".asp-resonance-regular"), pointsLeft * ticketCost);
    const boostedRolls = Math.min(Math.floor(pointsLeft / 2), Math.floor(storeWindow.avatarTokens / tokenCost));
    const showBoosted = matchingPools.length > 0 && boostedRolls > 0;
    const $boosted = $panel.find(".asp-resonance-boosted").prop("hidden", !showBoosted);
    if (showBoosted) {
        const tokens = boostedRolls * tokenCost;
        $boosted.find(".asp-resonance-token-use").text(`With ${tokens} avatar ${tokens === 1 ? "token" : "tokens"}`);
        renderResonancePlan($boosted, (pointsLeft - boostedRolls) * ticketCost);
    }
}

// Explain progress and why an estimate might be unavailable
function describeResonanceTarget({ color, active }, goal) {
    const resonance = storeWindow.resonanceSystem;
    if (!resonance.gotTarget) {
        return `${resonance.currentPoints} / ${resonance.MAX_POINTS_WITHOUT_TARGET} points banked. Set a target to earn beyond this limit.`;
    }
    if (!color) return "This skin is missing from the store catalog.";
    if (!active) return "Out of rotation. Rolls earn no points for this target.";
    if (!(goal > 0)) return "The point goal is unavailable.";
    const pointsLeft = goal - resonance.currentPoints;
    return pointsLeft > 0 ? `${pointsLeft} points to unlock` : "Resonance goal reached";
}

// Show the ticket cost and how many levels would cover any shortfall
function renderResonancePlan($plan, tickets) {
    $plan.find(".asp-resonance-cost").text(`${tickets} tickets`);
    const $affordability = $plan.find(".asp-resonance-affordability");
    const shortfall = tickets - xpBar.currentTicketCount;
    if (shortfall <= 0) {
        $affordability.text("Enough tickets on hand");
        return;
    }

    let level = xpBar.level;
    let earned = 0;
    while (earned < shortfall) {
        level++;
        earned += level % 10 === 0 ? 6 : 1;
    }
    $affordability.text(`${shortfall} tickets short · est. level ${level} (+${level - xpBar.level})`);
}

// Show one gain estimate above the circle on the final roll screen
function setupResonanceRollPreview(rollSelector) {
    const $preview = $(/*html*/`<div id="aspRollResonance"></div>`).insertAfter("#swTicketRewardCenter");
    return (target) => {
        if (rollSelector.activePrice === undefined) return;
        const amount = rollSelector.activePrice === rollSelector.ONE_ROLL_PRICE ? 1 : 10;
        const points = estimateRollResonance(target, rollSelector.targetSelector.currentTarget, amount);
        $preview.text(`+${points} resonance`);
    };
}

// Predict gains from the selected pool, including the cap without a target
function estimateRollResonance(target, selected, amount) {
    const resonance = storeWindow.resonanceSystem;
    if (!resonance.gotTarget) {
        const room = Math.max(0, resonance.MAX_POINTS_WITHOUT_TARGET - resonance.currentPoints);
        return Math.min(room, amount);
    }
    if (!target.active) return 0;
    const matches = selected && target.matchingPools.some(pool => pool.id === selected.id);
    return matches ? amount * 2 : amount;
}

// Match the native resonance target by outfit and exact color
function isResonanceTarget(avatarId, colorId) {
    const resonance = storeWindow.resonanceSystem;
    return resonance.gotTarget && resonance.targetAvatarId === avatarId && resonance.targetColorId === colorId;
}

// Open the outfit and preview the exact color even when filters hide its tile
function openResonanceSkin(color) {
    const avatar = color.avatar;
    if (storeWindow.inBackgroundMode) storeWindow.toggleBackgroundSelect();
    switchTab("aspAvatar");
    openOutfitInStore(avatar.parentCharacter, avatar);
    storeWindow.handleAvatarSelected(color.fullDescription, color.backgroundDescription, color.frontDecorationId, color.backDecorationId);

    const tile = color.$content[0];
    requestAnimationFrame(() => {
        if (tile.getClientRects().length) tile.scrollIntoView({ block: "nearest" });
    });
}

// Cost-tier bucket for a color: 0 = Standard (note-priced), 1-4 = Common/Rare/Epic/Legendary, 5 = Unique
function storeColorTierBucket(c) {
    if (!c) return 0;
    if (c.unique) return 5;
    return Number(c.defaultColor ? c.avatar?.ticketTier : c.ticketTier) || 0;
}

// Small tier glyph for wishlist rows (same assets as context panel)
function wishlistTierIconHtml(c) {
    const tier = storeColorTierBucket(c);
    const icon = TIER_MAP[tier].icon;
    const title = escapeHtml(TIER_MAP[tier].title ?? "");
    if (icon.type === "img") {
        return `<img class="asp-wishlist-tier-icon" src="${escapeHtml(icon.src)}" alt="" title="${title}" decoding="async">`;
    }
    return `<i class="${escapeHtml(icon.classes)} asp-wishlist-tier-icon" title="${title}" aria-hidden="true"></i>`;
}

// Per-tier breakdown rows for an outfit's colors
// Cost-tier bucket for a color: 0 = Standard (note-priced), 1-4 = Common/Rare/Epic/Legendary, 5 = Unique
// Default colors use the avatar's ticketTier since the unlock cost is the avatar's; other colors use their own
function tierBreakdownRows(avatar) {
    const owned = [0, 0, 0, 0, 0, 0];
    const total = [0, 0, 0, 0, 0, 0];
    for (const color of avatar.colors) {
        const t = storeColorTierBucket(color);
        total[t]++;
        if (color.unlocked) owned[t]++;
    }
    return Object.entries(TIER_MAP).map(([t, tier]) => ({
        icon: tier.icon,
        label: tier.name,
        owned: owned[t],
        total: total[t],
        title: tier.title,
    }));
}

// Per-outfit breakdown rows for a character preview page. Each row uses the outfit's default-color head as its icon
function outfitBreakdownRows(character) {
    return character.avatars.map((avatar) => {
        const total = avatar.colors.length;
        const owned = avatar.colors.filter((c) => c.unlocked).length;
        const headUrl = avatarHeadUrl(avatar);
        const icon = headUrl
            ? { type: "img", src: headUrl }
            : { type: "fa", classes: "fa fa-question-circle-o" };
        return { icon, label: avatar.outfitName || `Outfit #${avatar.outfitId}`, owned, total };
    });
}

// Per-character (group) breakdown rows for the emotes view. Group name maps to a StoreCharacter's defaultAvatar for a head icon
function emoteBreakdownRows(groups) {
    return groups.map((group) => {
        const total = group.emotes.length;
        const owned = group.emotes.filter((e) => e.unlocked).length;
        const character = storeWindow.topBar.characters.find((c) => c.defaultAvatar?.avatarName === group.name);
        const headUrl = avatarHeadUrl(character?.defaultAvatar);
        const icon = headUrl
            ? { type: "img", src: headUrl }
            : { type: "fa", classes: "fa fa-question-circle-o" };
        return { icon, label: group.name || "(unnamed)", owned, total };
    });
}

// Full-catalog skin counts for #aspContextPanel when not on avatar / emote / background / decoration views
function catalogAllSkinsContext() {
    const all = getAllStoreColors();
    return {
        name: "All Skins",
        owned: all.filter((c) => c.unlocked).length,
        total: all.length,
        breakdown: null,
    };
}

// Builds the right-side context block (name + owned + breakdown) based on current store view
function readSearchContext() {
    const first = storeWindow.mainContainer.currentContent[0];
    if (!first || storeWindow.topBar.tickets.displayed || storeWindow.topBar.favorites.open) {
        return catalogAllSkinsContext();
    }
    if (storeWindow.topBar.emotes.open) {
        const groups = storeWindow.mainContainer.currentContent;
        const emotes = groups.flatMap((g) => g.emotes);
        return {
            name: "Emotes",
            owned: emotes.filter((e) => e.unlocked).length,
            total: emotes.length,
            breakdown: emoteBreakdownRows(groups),
        };
    }
    if (storeWindow.topBar.backgrounds.open) {
        const backgrounds = storeWindow.topBar.backgrounds.backgrounds;
        return {
            name: "Backgrounds",
            owned: backgrounds.filter((b) => b.unlocked).length,
            total: backgrounds.length,
            breakdown: null
        };
    }
    // Store Decorations page is missing addContentChangeListener, so .open fails
    if (first.constructor.name === "StoreDecorationTypeSelectionButton") {
        const decorations = storeWindow.topBar.decorations.decorations;
        return {
            name: "Decorations",
            owned: decorations.filter((d) => d.unlocked).length,
            total: decorations.length,
            breakdown: null
        };
    }
    if (first.constructor.name === "StoreAvatar") {
        const breakdown = outfitBreakdownRows(first.parentCharacter);
        return {
            name: first.avatarName || `Character #${first.parentCharacter.characterId}`,
            owned: breakdown.reduce((s, r) => s + r.owned, 0),
            total: breakdown.reduce((s, r) => s + r.total, 0),
            breakdown: breakdown,
        };
    }
    if (first.constructor.name === "StoreColor") {
        const breakdown = tierBreakdownRows(first.avatar);
        return {
            name: `${first.avatar.outfitName} ${first.avatar.avatarName}`.trim(),
            owned: breakdown.reduce((s, r) => s + r.owned, 0),
            total: breakdown.reduce((s, r) => s + r.total, 0),
            breakdown: breakdown,
        }
    }
    return catalogAllSkinsContext();
}

// Renders breakdown rows into #aspContextBreakdown. Each row: { icon?: {type:"img",src} | {type:"fa",classes}, label, owned, total, title? }
function renderContextBreakdown(breakdown) {
    const $container = $("#aspContextBreakdown");
    $container.empty();
    if (!breakdown?.length) {
        $container.hide();
        return;
    }
    $container.show();
    for (const row of breakdown) {
        const $row = $('<div class="asp-breakdown-row"></div>');
        if (row.title) $row.attr("title", row.title);
        if (row.icon?.type === "img") {
            $('<img class="asp-breakdown-icon" alt="">').attr("src", row.icon.src).appendTo($row);
        }
        else if (row.icon?.type === "fa") {
            $(`<i class="${row.icon.classes} asp-breakdown-icon" aria-hidden="true"></i>`).appendTo($row);
        }
        else {
            $('<span class="asp-breakdown-icon"></span>').appendTo($row);
        }
        $('<span class="asp-breakdown-label"></span>').text(row.label).appendTo($row);
        $('<span class="asp-breakdown-fraction"></span>').text(`${row.owned}/${row.total}`).appendTo($row);
        $container.append($row);
    }
}

// Refreshes match counts, page indicator, nav button enabled state, and the context (name + owned + breakdown) panel
function updateSearchPanel() {
    const query = normalizeSearchQuery($searchInput.val());
    const { pages, matchCount } = readCatalogSearch(query);
    const $tiles = $("#swContentAvatarContainer .swAvatarTile");

    // Matches / skins line (catalog totals respect current top filters via inFilter)
    if (query) {
        const visibleMatches = $tiles.not(".asp-search-hidden").length;
        $("#aspSearchMatches").html(`Matches: <b>${visibleMatches}</b> here · <b>${matchCount}</b> in store`);
    }
    else {
        $("#aspSearchMatches").html(`Skins: <b>${$tiles.length}</b> here · <b>${matchCount}</b> in store`);
    }

    // Page line
    const index = pages.findIndex((p) => p.avatar.$topIcon.hasClass("selected"));
    const current = index >= 0 ? index + 1 : "–";
    $("#aspSearchPage").html(`Page <b>${current}</b> / <b>${pages.length || 0}</b>`);

    // Prev/Next enabled state
    $("#aspSearchPrevBtn, #aspSearchNextBtn").prop("disabled", !pages.length);

    // Context: name + owned bar + breakdown
    const ctx = readSearchContext();
    $("#aspContextName").text(ctx.name);
    const pct = ctx.total > 0 ? Math.round((ctx.owned / ctx.total) * 100) : 0;
    $("#aspContextProgressBar").css("width", `${pct}%`);
    $("#aspContextProgressText").text(`${pct}%`);
    $("#aspContextOwnedFraction").text(`${ctx.owned}/${ctx.total}`);
    renderContextBreakdown(ctx.breakdown);
}

// Filter skin and outfit tiles using catalog data, and other store tiles using their rendered text
function applyAvatarSearchFilter() {
    const query = normalizeSearchQuery($searchInput.val());
    const $tiles = $("#swContentAvatarContainer .swAvatarTile");
    if (!query) {
        $tiles.removeClass("asp-search-hidden");
        updateSearchPanel();
        return;
    }

    const models = new Map(storeWindow.mainContainer.currentContent.map((model) => [model.$content[0], model]));
    $tiles.each(function () {
        const $tile = $(this);
        const model = models.get(this);
        let matches;
        if (model instanceof StoreColor) {
            matches = storeColorMatchesSearch(model, query);
        }
        else if (model instanceof StoreAvatar) {
            matches = model.inFilter && model.colors.some((color) => storeColorMatchesSearch(color, query));
        }
        else {
            matches = model?.inFilter !== false && tileSearchHaystack($tile).includes(query);
        }
        $tile.toggleClass("asp-search-hidden", !matches);
    });
    updateSearchPanel();
}

// Flattens every outfit’s `colors` from `storeWindow.getAllAvatars()` into one array
function getAllStoreColors() {
    return storeWindow.getAllAvatars().flatMap((avatar) => avatar.colors);
}

// Wait for an unlock response that can be matched to the requested skin
function sendUnlockAvatarAndWait(avatarId, colorId, timeoutMs = 10000) {
    return new Promise((resolve, reject) => {
        let timer;
        const listener = new Listener("unlock avatar", (payload) => {
            if (payload.succ) {
                if (payload.unlockedAvatars?.some((skin) => skin.avatarId === avatarId && skin.colorId === colorId)) {
                    finish();
                }
            }
            else if (payload.avatarId === avatarId && payload.colorId === colorId) {
                finish(new Error(String(payload.error ?? "Unlock failed")));
            }
        });
        const finish = (error) => {
            clearTimeout(timer);
            listener.unbindListener();
            if (error) reject(error);
            else resolve();
        };

        listener.bindListener();
        timer = setTimeout(() => finish(new Error("No matching unlock confirmation arrived. Check ownership before retrying.")), timeoutMs);
        try {
            socket.sendCommand({
                type: "avatar",
                command: "unlock avatar",
                data: { avatarId, colorId },
            });
        }
        catch (error) {
            finish(error);
        }
    });
}

// Format the skins in a purchase or result without inserting catalog text as HTML
function bulkBuySkinList(colors, prerequisite) {
    if (!colors.length) return "";
    const rows = colors.map((color) => {
        const suffix = color === prerequisite ? " (required default skin)" : "";
        return `<li>${escapeHtml(capitalizeMajorWords(color.name))}${suffix}</li>`;
    });
    return `<ul class="asp-bulk-skin-list">${rows.join("")}</ul>`;
}

// Confirm and unlock the matching skins on a single outfit page
async function bulkBuy(content) {
    const $buyButton = $("#aspBuyAllBtn");
    if ($buyButton.prop("disabled")) return;

    if (!(content[0] instanceof StoreColor)) {
        Swal.fire({ title: "Nothing to buy", text: "Open an outfit’s color list first.", icon: "info" });
        return;
    }

    const avatar = content[0].avatar;
    const query = normalizeSearchQuery($searchInput.val());
    const colors = content.filter((color) => color instanceof StoreColor && color.avatar === avatar
        && !wishlistBuyBlockReason(color) && storeColorMatchesSearch(color, query));
    if (!colors.length) {
        Swal.fire({ title: "Nothing to buy", text: "No unowned, available skins match the current search and filters.", icon: "info" });
        return;
    }

    let prerequisite;
    if (!avatar.unlocked) {
        const defaultColor = avatar.getColor(avatar.defaultColorId);
        const reason = wishlistBuyBlockReason(defaultColor);
        if (reason) {
            Swal.fire({ title: "Cannot bulk buy", text: `Required default skin: ${reason}.`, icon: "info" });
            return;
        }
        const defaultIndex = colors.indexOf(defaultColor);
        if (defaultIndex >= 0) colors.splice(defaultIndex, 1);
        else prerequisite = defaultColor;
        colors.unshift(defaultColor);
    }

    let noteTotal = 0;
    let rhythmTotal = 0;
    let outfitUnlocked = avatar.unlocked;
    for (const color of colors) {
        for (const item of getAvatarUnlockPriceItems(color, outfitUnlocked)) {
            const patreonUnlocked = item.patreonTierToUnlock > 0 && item.patreonTierToUnlock <= patreon.backerLevel;
            if (item.realMoneyPrice > 0 && !patreonUnlocked) {
                Swal.fire({ title: "Use regular checkout", text: "This outfit requires a real-money purchase.", icon: "info" });
                return;
            }
            noteTotal += Number(item.notePrice) || 0;
            rhythmTotal += Number(item.rhythmPrice) || 0;
        }
        outfitUnlocked = true;
    }

    const notesBalance = xpBar.currentCreditCount || 0;
    const rhythmBalance = storeWindow.rhythm || 0;
    if (noteTotal > notesBalance || rhythmTotal > rhythmBalance) {
        Swal.fire({
            title: "Not enough notes or rhythm",
            text: `This purchase needs ${noteTotal.toLocaleString()} notes and ${rhythmTotal.toLocaleString()} rhythm. You have ${notesBalance.toLocaleString()} notes and ${rhythmBalance.toLocaleString()} rhythm.`,
            icon: "error",
        });
        return;
    }

    const outfitName = escapeHtml(`${avatar.outfitName} ${avatar.avatarName}`);
    const cost = `${noteTotal.toLocaleString()} notes and ${rhythmTotal.toLocaleString()} rhythm`;
    const dryRun = disableBulkBuy;
    $buyButton.prop("disabled", true);
    try {
        const result = await Swal.fire({
            title: "Review bulk purchase",
            html: `<p><b>${outfitName}</b> · ${colors.length} skins · ${cost}</p>`
                + `<p>Balance: ${notesBalance.toLocaleString()} notes and ${rhythmBalance.toLocaleString()} rhythm</p>`
                + bulkBuySkinList(colors, prerequisite)
                + (dryRun ? '<p class="asp-sw-warn">Dry run. No currency will be spent.</p>' : ""),
            icon: "warning",
            showCancelButton: true,
            focusCancel: true,
            confirmButtonText: dryRun ? "Log purchase" : "Buy skins",
        });
        if (!result.isConfirmed) return;
        if (dryRun) {
            console.log("[Avatar Store Plus] Bulk buy dry run", { noteTotal, rhythmTotal });
            console.table(colors.map((color) => ({
                avatarId: avatar.avatarId,
                colorId: color.colorId,
                name: color.name,
            })));
            return;
        }

        const purchased = [];
        const skipped = [];
        for (const color of colors) {
            await new Promise((resolve) => setTimeout(resolve, BULK_BUY_DELAY_MS));
            if (color.unlocked) {
                skipped.push(color);
                continue;
            }

            try {
                await sendUnlockAvatarAndWait(avatar.avatarId, color.colorId);
                purchased.push(color);
            }
            catch (error) {
                const remaining = colors.length - purchased.length - skipped.length - 1;
                await Swal.fire({
                    title: "Bulk buy stopped",
                    html: `<p>Stopped at <b>${escapeHtml(capitalizeMajorWords(color.name))}</b>. ${escapeHtml(error.message)}</p>`
                        + `<p>${purchased.length} purchased, ${skipped.length} already owned, ${remaining} still in the queue.</p>`
                        + bulkBuySkinList(purchased),
                    icon: "error",
                });
                return;
            }
        }

        await Swal.fire({
            title: "Bulk buy complete",
            html: `<p>${purchased.length} purchased, ${skipped.length} already owned.</p>` + bulkBuySkinList(purchased),
            icon: "success",
        });
    }
    finally {
        $buyButton.prop("disabled", false);
    }
}

// Random `StoreColor` among skins currently allowed by filters
function getRandomFilteredStoreColor() {
    const pool = getAllStoreColors().filter((c) => c.inFilter);
    if (!pool.length) return undefined;
    return pool[Math.floor(Math.random() * pool.length)];
}

// Filtered outfit default backgrounds + unlocked unique backgrounds, each passing the skin-bonus gate
function getFilteredBackgroundDescriptionsForAvatar(avatarDesc) {
    const fromSkins = getAllStoreColors()
        .filter((c) => c.inFilter)
        .map((c) => c.backgroundDescription)
        .filter((bd) => comboPassesSkinBonusGate(avatarDesc, bd));
    const uniq = storeWindow
        .getAllUniqueBackgrounds()
        .filter((b) => b.unlocked)
        .map((b) => b.backgroundDescription)
        .filter((bd) => comboPassesSkinBonusGate(avatarDesc, bd));
    return fromSkins.concat(uniq);
}

/**
 * True if this avatar + background preview would not hit the disabled "Missing Skin Bonus" state
 * Mirrors storeAvatarColumn: paired default BG, unique BG, or 10+ unlocks on the background’s source outfit
 */
function comboPassesSkinBonusGate(avatarDesc, bgDesc) {
    if (!avatarDesc || !bgDesc) return false;
    if (avatarDesc.avatarId === bgDesc.avatarId && avatarDesc.colorId === bgDesc.colorId) {
        return true;
    }
    if (bgDesc.backgroundUniqueId) {
        return true;
    }
    if (bgDesc.avatarId == null) {
        return true;
    }
    return storeWindow.getAvatarBonusUnlocked(bgDesc.avatarId);
}

// Sets randomized accessory (option) on/off on a copied avatar description when randomize asks for it
function applyAccessoryToAvatarDesc(avatarDesc, curA, randAvatar, randAccessory) {
    if (randAvatar && !randAccessory) {
        avatarDesc.optionActive = curA.optionActive;
    }
    else if (randAvatar && randAccessory) {
        if (avatarDesc.optionName === "None") {
            avatarDesc.optionActive = false;
        }
        else {
            avatarDesc.optionActive = Math.random() < 0.5;
        }
    }
    else if (!randAvatar && randAccessory && avatarDesc.optionName !== "None") {
        avatarDesc.optionActive = Math.random() < 0.5;
    }
}

/**
 * Applies random picks to the store preview per checkbox: avatar skin, background art, and outfit accessory toggle
 * (option on/off — same control as #swRightColumnAvatarToggleButton; see storeAvatarColumn toggle + optionActive)
 * Preserves front/back decoration tile selections by passing current decoration ids into handleAvatarSelected
 * Skins use `StoreColor.inFilter` (modern ASP top filters or legacy store filters). Skin-bonus rules still apply when mixing BGs
 */
function randomizeSelectedParts() {
    const randAvatar = $("#aspRandPartAvatar").prop("checked");
    const randBg = $("#aspRandPartBackground").prop("checked");
    const randAccessory = $("#aspRandPartAccessory").prop("checked");
    if (!randAvatar && !randBg && !randAccessory) return;

    const col = storeWindow.avatarColumn;
    const curA = col.currentAvatar;
    const curB = col.currentBackground;
    if (!curA || !curB) return;

    const needFullColumn = randAvatar || randAccessory;
    if (needFullColumn && storeWindow.inBackgroundMode) {
        storeWindow.toggleBackgroundSelect();
    }

    let avatarDesc;
    let bgDesc;

    if (randAvatar && randBg) {
        const skinA = getRandomFilteredStoreColor();
        if (!skinA) return;
        avatarDesc = { ...skinA.fullDescription };
        applyAccessoryToAvatarDesc(avatarDesc, curA, true, randAccessory);
        const pool = getFilteredBackgroundDescriptionsForAvatar(avatarDesc);
        bgDesc = pool.length
            ? pool[Math.floor(Math.random() * pool.length)]
            : skinA.backgroundDescription;
    }
    else if (randAvatar && !randBg) {
        const compatible = getAllStoreColors().filter(
            (c) => c.inFilter && comboPassesSkinBonusGate(c.fullDescription, curB)
        );
        let skin;
        let usePairedBg = false;
        if (compatible.length) {
            skin = compatible[Math.floor(Math.random() * compatible.length)];
        }
        else {
            skin = getRandomFilteredStoreColor();
            if (!skin) return;
            usePairedBg = true;
        }
        avatarDesc = { ...skin.fullDescription };
        applyAccessoryToAvatarDesc(avatarDesc, curA, true, randAccessory);
        bgDesc = usePairedBg ? skin.backgroundDescription : curB;
    }
    else if (!randAvatar && randBg) {
        avatarDesc = { ...curA };
        applyAccessoryToAvatarDesc(avatarDesc, curA, false, randAccessory);
        const pool = getFilteredBackgroundDescriptionsForAvatar(avatarDesc);
        if (!pool.length) return;
        bgDesc = pool[Math.floor(Math.random() * pool.length)];
    }
    else {
        avatarDesc = { ...curA };
        applyAccessoryToAvatarDesc(avatarDesc, curA, false, randAccessory);
        bgDesc = curB;
    }

    const frontId = col.currentFrontDecoration?.decorationId;
    const backId = col.currentBackDecoration?.decorationId;
    storeWindow.handleAvatarSelected(avatarDesc, bgDesc, frontId, backId);
}

// Maps a visible .swAvatarTile to mainContainer.currentContent[i] (same order as tiles in #swContentAvatarContainer)
function resolveStoreModelFromAvatarTile($tile) {
    const content = storeWindow.mainContainer.currentContent;
    if (!content.length) return null;
    const index = $("#swContentAvatarContainer .swAvatarTile").index($tile);
    if (index < 0) return null;
    return content[index] ?? null;
}

// Refresh each store view after AMQ has updated the corresponding ownership data
function bindStoreOwnershipListeners() {
    bindGameListener("unlock avatar", syncWishlistBuyButtons, { afterClient: true });
    bindGameListener("lock avatar", syncWishlistBuyButtons, { afterClient: true });
    bindGameListener("emote unlocked", updateSearchPanel, { afterClient: true });
    bindGameListener("emote locked", updateSearchPanel, { afterClient: true });
    bindGameListener("background unlocked", updateSearchPanel, { afterClient: true });
    bindGameListener("background locked", updateSearchPanel, { afterClient: true });
    bindGameListener("decoration unlocked", updateSearchPanel, { afterClient: true });
    bindGameListener("decoration locked", updateSearchPanel, { afterClient: true });
}

// Bind a game event, optionally waiting for AMQ's synchronous handlers to finish
function bindGameListener(eventName, handler, { afterClient = false } = {}) {
    const callback = afterClient
        ? data => queueMicrotask(() => handler(data))
        : handler;

    new Listener(eventName, callback).bindListener();
}

// Short tier label from amq-client `typeKey` (avatar_window.avatar_states.*)
function tierShortLabelFromTypeKey(typeKey) {
    if (!typeKey || typeof typeKey !== "string") return "?";
    if (typeKey.includes("unique")) return "unique";
    if (typeKey.includes("unavailable")) return "unavailable";
    if (typeKey.includes("limited")) return "limited";
    if (typeKey.includes("exclusive")) return "exclusive";
    if (typeKey.includes("standard")) return "standard";
    return typeKey;
}

// Show hints on hover and dismiss them before a click can act on the UI
function addHoverHelp($controls, options = {}) {
    return $controls.popover({
        placement: "bottom",
        container: "#gameContainer",
        animation: false,
        ...options,
        trigger: "hover"
    }).each(function () {
        const $control = $(this);
        // Use Bootstrap's hover exit to cancel any delayed show as well
        const dismiss = () => $control.triggerHandler("mouseleave.popover");
        $control.on("mouseenter.amqHoverHelp", () => {
            $control.attr("data-amq-hover-help-active", "");
            document.addEventListener("click", dismiss, true);
        });
        $control.on("hide.bs.popover.amqHoverHelp", () => {
            $control.removeAttr("data-amq-hover-help-active");
            document.removeEventListener("click", dismiss, true);
        });
    });
}

// Select a tab and show its matching section
function switchTab(tabKey) {
    const $tabRoot = $("#swRightColumnBottomInner");
    const wasWishlist = $tabRoot.find(".tab.selected").attr("data-tab") === "aspWishlist";
    $tabRoot.find(".tab").removeClass("selected");
    $tabRoot.find(".tabSection").hide();
    $tabRoot.find(`.tab[data-tab="${tabKey}"]`).addClass("selected");
    $tabRoot.find(`.tabSection[data-tab="${tabKey}"]`).show();
    if (tabKey === "aspSearch") {
        queueMicrotask(updateSearchPanel);
    }
    // Wishlist animations only change when entering or leaving the tab
    const isWishlist = tabKey === "aspWishlist";
    if (isWishlist !== wasWishlist) {
        const method = isWishlist ? "handleDisplayed" : "handleDetatched";
        $wishlist?.find(".asp-wishlist-row").each(function () {
            $(this).data("aspHeadHandler")?.[method]();
        });
    }
}

// Manage hotkey bindings, recording, and settings editor
class HotkeyController {
    static bindingTypes = { key: "string", ctrl: "boolean", alt: "boolean", shift: "boolean" };

    static normalizeKey(key) {
        const uppercase = key.toUpperCase();
        if ([...key].length === 1 && [...uppercase].length !== 1) return key;
        return uppercase;
    }

    // Keep valid fields and silently replace invalid values with defaults
    static normalizeBinding(value, fallback = { key: "", ctrl: false, alt: false, shift: false }) {
        if (!value || typeof value !== "object" || Array.isArray(value)) {
            return { ...fallback };
        }

        const binding = {};
        for (const [field, type] of Object.entries(HotkeyController.bindingTypes)) {
            const savedValue = value[field];
            if (typeof savedValue !== type) {
                binding[field] = fallback[field];
                continue;
            }
            binding[field] = field === "key" ? HotkeyController.normalizeKey(savedValue) : savedValue;
        }
        return binding;
    }

    // Restore known actions and discard unrecognized saved entries
    static normalizeBindings(value, defaults) {
        const bindings = {};
        if (!value || typeof value !== "object" || Array.isArray(value)) {
            value = {};
        }
        for (const [action, fallback] of Object.entries(defaults)) {
            bindings[action] = HotkeyController.normalizeBinding(value[action], fallback);
        }
        return bindings;
    }

    static getDefaults(actions) {
        const defaults = {};
        for (const [action, definition] of Object.entries(actions)) {
            defaults[action] = HotkeyController.normalizeBinding(definition.defaultBinding);
        }
        return defaults;
    }

    constructor({ actions, savedBindings, onChange }) {
        this.actions = actions;
        this.entries = Object.entries(actions);
        this.onChange = onChange;
        this.defaults = HotkeyController.getDefaults(actions);
        this.editors = new Map();
        this.recording = null;

        this.bindings = HotkeyController.normalizeBindings(savedBindings, this.defaults);
    }

    formatBinding(binding) {
        if (!binding.key) return "";
        const parts = [];
        if (binding.ctrl) parts.push("CTRL");
        if (binding.alt) parts.push("ALT");
        if (binding.shift) parts.push("SHIFT");
        parts.push(binding.key === " " ? "SPACE" : binding.key);
        return parts.join(" + ");
    }

    isSupportedEvent(event) {
        if (!event.key || event.metaKey || event.isComposing || event.getModifierState("AltGraph")) return false;
        const key = HotkeyController.normalizeKey(event.key);
        return !["SHIFT", "CONTROL", "ALT", "META", "ALTGRAPH", "DEAD", "PROCESS", "UNIDENTIFIED"].includes(key);
    }

    start() {
        document.addEventListener("keydown", this.handleKeydown);
    }

    destroy() {
        this.cancelRecording();
        document.removeEventListener("keydown", this.handleKeydown);
        this.editors.clear();
    }

    // Prepare bindings for a backup restore without changing live settings
    normalizeImportedBindings(value) {
        const imported = value && typeof value === "object" && !Array.isArray(value) ? value : {};
        const bindings = {};
        for (const [action, fallback] of Object.entries(this.defaults)) {
            bindings[action] = Object.hasOwn(imported, action)
                ? HotkeyController.normalizeBinding(imported[action])
                : { ...fallback };
        }
        return bindings;
    }

    setBindings(value) {
        const bindings = this.normalizeImportedBindings(value);
        this.stopRecording();
        Object.assign(this.bindings, bindings);
        this.refreshEditors();
    }

    handleKeydown = event => {
        if (this.recording || !this.isSupportedEvent(event)) return;
        const key = HotkeyController.normalizeKey(event.key);

        // Run all enabled matches, including while typing
        for (const [action, definition] of this.entries) {
            const binding = this.bindings[action];
            if (!binding.key || binding.key !== key) continue;
            if (binding.ctrl !== event.ctrlKey) continue;
            if (binding.alt !== event.altKey) continue;
            if (binding.shift !== event.shiftKey) continue;
            if (definition.enabled && !definition.enabled(event)) continue;

            event.preventDefault();
            definition.run();
        }
    };

    refreshEditors() {
        for (const [action, editor] of this.editors) {
            const text = this.formatBinding(this.bindings[action]);
            editor.button.textContent = text || "—";
            editor.button.classList.remove("recording");
            editor.button.classList.toggle("unset", !this.bindings[action].key);
            editor.clear.hidden = !this.bindings[action].key;
        }
    }

    stopRecording() {
        if (!this.recording) return false;
        document.removeEventListener("keydown", this.captureKeydown, true);
        this.recording.button.removeEventListener("blur", this.cancelRecording);
        window.removeEventListener("blur", this.cancelRecording);
        this.recording = null;
        return true;
    }

    cancelRecording = () => {
        if (this.stopRecording()) this.refreshEditors();
    };

    commitBinding(action, binding) {
        this.stopRecording();
        this.bindings[action] = binding;
        this.refreshEditors();
        this.onChange();
    }

    captureKeydown = event => {
        event.stopImmediatePropagation();
        if (event.isComposing) return;
        event.preventDefault();

        const unmodified = !event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey;
        if (unmodified && event.key === "Escape") {
            this.cancelRecording();
            return;
        }
        if (unmodified && ["Delete", "Backspace"].includes(event.key)) {
            this.commitBinding(this.recording.action, HotkeyController.normalizeBinding());
            return;
        }
        if (!this.isSupportedEvent(event)) return;

        this.commitBinding(this.recording.action, {
            key: HotkeyController.normalizeKey(event.key),
            ctrl: event.ctrlKey,
            alt: event.altKey,
            shift: event.shiftKey
        });
    };

    startRecording(action) {
        this.cancelRecording();
        const editor = this.editors.get(action);
        this.recording = { action, button: editor.button };
        editor.button.focus();
        editor.button.classList.remove("unset");
        editor.button.classList.add("recording");
        editor.button.textContent = "Press keys…";
        editor.button.addEventListener("blur", this.cancelRecording);
        window.addEventListener("blur", this.cancelRecording);
        document.addEventListener("keydown", this.captureKeydown, true);
    }

    renderTable(tbody) {
        this.stopRecording();
        this.editors.clear();
        tbody.replaceChildren();

        for (const [action, definition] of this.entries) {
            const row = document.createElement("tr");
            const label = document.createElement("td");
            label.textContent = definition.label;
            const controlsCell = document.createElement("td");
            const controls = document.createElement("div");
            controls.className = "asp-hotkey-controls";

            const button = document.createElement("button");
            button.type = "button";
            button.className = "hk-input";
            button.dataset.hotkeyAction = action;
            button.addEventListener("click", () => this.startRecording(action));

            const clear = document.createElement("button");
            clear.type = "button";
            clear.className = "hk-clear";
            clear.title = "Clear shortcut";
            clear.addEventListener("click", () => this.commitBinding(action, HotkeyController.normalizeBinding()));

            const icon = document.createElement("i");
            icon.className = "fa fa-trash";
            icon.setAttribute("aria-hidden", "true");
            clear.append(icon);

            controls.append(button, clear);
            controlsCell.append(controls);
            row.append(label, controlsCell);
            tbody.append(row);
            this.editors.set(action, { button, clear });
        }
        this.refreshEditors();
    }
}

// Normalize and validate wishlist entries loaded from storage
function normalizeWishlistFromStorage(raw) {
    if (!Array.isArray(raw)) return [];
    const out = [];
    for (const e of raw) {
        if (!e || e.avatarId == null || e.colorId == null) continue;
        const avatarId = Number(e.avatarId);
        const colorId = Number(e.colorId);
        if (Number.isNaN(avatarId) || Number.isNaN(colorId)) continue;
        if (out.some((x) => x.avatarId === avatarId && x.colorId === colorId)) continue;
        out.push({ avatarId, colorId });
    }
    return out;
}

// Normalize and validate wishlist sort data loaded from storage
function normalizeWishlistSort(raw) {
    if (!raw || typeof raw !== "object") return { mode: "catalog", ascending: true };
    const mode = ["catalog", "alpha", "tier"].includes(raw.mode) ? raw.mode : "catalog";
    const ascending = raw.ascending !== false;
    return { mode, ascending };
}

// Download the current settings and wishlist with a backup timestamp
function exportAvatarStorePlusData() {
    const exportedAt = new Date().toISOString();
    const time = exportedAt.replace(/[:.]/g, "-").slice(0, 19);
    downloadJson({ exportedAt, ...getSettingsData() }, `avatarStorePlus-backup-${time}.json`, 2);
}

// Download JSON and release the temporary link and object URL
function downloadJson(data, fileName, indent = 0) {
    const json = JSON.stringify(data, null, indent);
    const blob = new Blob([json], { type: "application/json" });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    try {
        link.href = url;
        link.download = fileName;
        link.hidden = true;
        document.body.appendChild(link);
        link.click();
    }
    finally {
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 0);
    }
}

// Prepare and save the backup before exposing any changes in the store
async function importAvatarStorePlusData() {
    const file = this.files[0];
    this.value = "";
    if (!file) return;

    this.disabled = true;
    let settings;
    let restoreHotkeys;
    try {
        const data = JSON.parse(await file.text());
        settings = prepareAvatarStorePlusImport(data);
        restoreHotkeys = Object.hasOwn(data, "hotKeys");
        saveSettings(settings);
    }
    catch (error) {
        Swal.fire({ title: "Import failed", text: error.message || "Could not import the file.", icon: "error" });
        return;
    }
    finally {
        this.disabled = false;
    }
    applySettingsData(settings);
    if (restoreHotkeys) hotkeyController.setBindings(settings.hotKeys);
    refreshImportedSettings();
    Swal.fire({ title: "Import complete", text: "Settings and wishlist were updated from the file.", icon: "success" });
}

// Normalize supplied fields while retaining current values for omitted settings
function prepareAvatarStorePlusImport(data) {
    if (!data || typeof data !== "object" || Array.isArray(data)) {
        throw new Error("File must be a single JSON object.");
    }
    if (data.wishlist != null && !Array.isArray(data.wishlist)) {
        throw new Error("wishlist must be an array.");
    }

    const settings = getSettingsData();
    for (const key of Object.keys(TILE_DIMENSION_PROPERTIES)) {
        if (!Object.hasOwn(data, key)) continue;
        const dimension = normalizeTileDimension(key, data[key]);
        if (dimension === null) throw new Error(`${key} must be a valid CSS dimension or an empty string.`);
        settings[key] = dimension;
    }
    for (const key of ["avatarInfoLogging", "disableBulkBuy", "legacyAvatarStoreFilters", "hideFilteredAvatars"]) {
        if (!Object.hasOwn(data, key)) continue;
        if (typeof data[key] !== "boolean") throw new Error(`${key} must be true or false.`);
        settings[key] = data[key];
    }
    if (data.wishlist != null) settings.wishlist = normalizeWishlistFromStorage(data.wishlist);
    if (data.wishlistSort != null) settings.wishlistSort = normalizeWishlistSort(data.wishlistSort);
    if (Object.hasOwn(data, "hotKeys")) {
        settings.hotKeys = hotkeyController.normalizeImportedBindings(data.hotKeys);
    }
    return settings;
}

// Validate a tile dimension against each CSS property that uses it
function normalizeTileDimension(key, value) {
    if (typeof value !== "string") return null;
    const dimension = value.trim();
    if (!dimension || TILE_DIMENSION_PROPERTIES[key].every((property) => CSS.supports(property, dimension))) {
        return dimension;
    }
    return null;
}

// Save a tile dimension only when the browser accepts it
function bindTileDimension(selector, key, initialValue, update) {
    const $input = $(selector);
    $input.val(initialValue).on("input", function () {
        this.setCustomValidity("");
    }).on("change", function () {
        const dimension = normalizeTileDimension(key, this.value);
        if (dimension === null) {
            this.setCustomValidity("Enter a valid CSS dimension, such as 200px, or leave the field empty.");
            this.reportValidity();
            return;
        }

        this.value = dimension;
        update(dimension);
        saveSettings();
        applyStyles();
    });
}

// Reflect imported preferences in the controls and current store views
function refreshImportedSettings() {
    $("#aspAvatarTileWidth").val(avatarTileWidth)[0].setCustomValidity("");
    $("#aspAvatarTileGap").val(avatarTileGap)[0].setCustomValidity("");
    $("#aspAvatarInfoLogging").prop("checked", avatarInfoLogging);
    $("#aspDisableBulkBuy").prop("checked", disableBulkBuy);
    $("#aspLegacyFiltersToggle").prop("checked", legacyAvatarStoreFilters);
    $("#aspHideFilteredAvatars").prop("checked", hideFilteredAvatars);
    applyAspStoreTopPanelsMode();
    refreshAspStoreGridForFilterHide();

    renderWishlist();
    syncWishlistSortUi();
    applyStyles();
}

// Read a JSON object from localStorage, returning an empty object if invalid
function readStorageObject(key) {
    let value;
    try {
        value = JSON.parse(localStorage.getItem(key));
    }
    catch {
        return {};
    }
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return value;
}

// Load validated preferences without changing runtime state
function loadSettings() {
    const settings = {
        avatarTileWidth: "",
        avatarTileGap: "",
        avatarInfoLogging: false,
        disableBulkBuy: false,
        legacyAvatarStoreFilters: false,
        hideFilteredAvatars: false,
        wishlist: [],
        wishlistSort: { mode: "catalog", ascending: true },
    };
    const savedSettings = readStorageObject("avatarStorePlus");

    for (const key of Object.keys(TILE_DIMENSION_PROPERTIES)) {
        settings[key] = normalizeTileDimension(key, savedSettings[key]) ?? settings[key];
    }
    for (const key of [
        "avatarInfoLogging", "disableBulkBuy", "legacyAvatarStoreFilters",
        "hideFilteredAvatars"
    ]) {
        if (typeof savedSettings[key] === "boolean") settings[key] = savedSettings[key];
    }
    settings.wishlist = normalizeWishlistFromStorage(savedSettings.wishlist);
    settings.wishlistSort = normalizeWishlistSort(savedSettings.wishlistSort);
    settings.hotKeys = savedSettings.hotKeys;
    return settings;
}

// Apply the prepared preferences to the individual runtime globals
function applySettingsData(settings) {
    avatarTileWidth = settings.avatarTileWidth;
    avatarTileGap = settings.avatarTileGap;
    avatarInfoLogging = settings.avatarInfoLogging;
    disableBulkBuy = settings.disableBulkBuy;
    legacyAvatarStoreFilters = settings.legacyAvatarStoreFilters;
    hideFilteredAvatars = settings.hideFilteredAvatars;
    wishlist = settings.wishlist;
    wishlistSort = settings.wishlistSort;
}

// Collect the same settings for local storage and backups
function getSettingsData() {
    return {
        hotKeys: hotkeyController.bindings,
        avatarTileWidth,
        avatarTileGap,
        avatarInfoLogging,
        disableBulkBuy,
        legacyAvatarStoreFilters,
        hideFilteredAvatars,
        wishlistSort,
        wishlist,
    };
}

// Save the current settings or a prepared backup before applying it
function saveSettings(settings = getSettingsData()) {
    localStorage.setItem("avatarStorePlus", JSON.stringify(settings));
}

// Apply styles
function applyStyles() {
    let css = /*css*/ `
        #swRightColumnBottomInner .tabContainer > button.tab {
            background: transparent;
            border: 0;
        }
        #swRightColumnBottomInner .tabContainer > button.tab > span {
            display: block;
            margin: 5px 0;
        }
        #aspAvatarTabContainer {
            display: flex;
            height: auto;
        }
        #aspAvatarTabContainer > .tab {
            flex: 1 1 0;
            width: auto;
            margin: 0;
            padding: 0;
        }
        #aspAvatarTabContainer .tab::before {
            transform: none;
        }
        #swContentAvatarContainer {
            padding-top: 135px;
        }
        #swRightColumnTop {
            overflow: hidden;
        }
        #swRightColumnTop h1 {
            margin: -2px 0 2px 67px;
        }
        .swFilterColumn {
            transform: translate(-40px);
        }
        #aspModernStoreTopFilters {
            font-size: 12px;
        }
        .asp-stf-heading-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            margin: 4px 0 2px 50px;
            line-height: 1;
            flex-wrap: wrap;
        }
        .asp-stf-heading-left {
            display: flex;
            align-items: baseline;
            gap: 8px;
            flex-wrap: wrap;
            min-width: 0;
        }
        .asp-stf-heading {
            font-size: 20px;
            font-weight: bold;
            margin: 0;
            line-height: 1;
        }
        .asp-stf-heading-count {
            font-size: 12px;
            font-weight: bold;
            opacity: 0.7;
        }
        .asp-stf-reset {
            flex-shrink: 0;
            padding: 0;
            font-size: 11px;
            opacity: 0.7;
            background: transparent;
            border: none;
            cursor: pointer;
            margin-right: 55px;
        }
        .asp-stf-reset:hover {
            opacity: 1;
        }
        .asp-stf-row {
            display: flex;
            align-items: center;
            gap: 6px;
        }
        .asp-stf-label {
            text-align: right;
            font-weight: bold;
            opacity: 0.7;
        }
        .asp-stf-segs {
            flex: 1 1 auto;
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 0 3px;
            min-width: 0;
            justify-content: flex-start;
        }
        .asp-stf-sep {
            color: rgba(255, 255, 255, 0.25);
            user-select: none;
            pointer-events: none;
            padding: 0 1px;
        }
        .asp-stf-seg {
            background: none;
            border: none;
            margin: 0;
            padding: 1px 3px;
            cursor: pointer;
            line-height: 1.2;
            border-radius: 2px;
            opacity: .7;
        }
        .asp-stf-seg:hover {
            opacity: 1;
        }
        .asp-stf-seg.active {
            background: var(--accentColor, #006ab7);
            color: #ffffff;
            font-weight: 700;
            padding: 2px 5px;
            opacity: 1;
        }
        .asp-stf-tiers-cluster {
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 6px;
            flex: 1 1 auto;
            min-width: 0;
        }
        .asp-stf-tiers {
            display: flex;
            align-items: center;
            gap: 4px;
            flex-wrap: wrap;
        }
        .asp-info-icon {
            flex: 0 0 auto;
            padding: 0 3px;
            margin: 0;
            cursor: pointer;
            line-height: 1;
            opacity: .7;
        }
        .asp-info-icon:hover {
            opacity: 1;
        }
        .asp-info-icon .fa {
            font-size: 14px;
            vertical-align: middle;
        }
        .asp-stf-tier {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            background: none;
            border: none;
            border-radius: 2px;
            padding: 2px;
            margin: 0;
            cursor: pointer;
            line-height: 0;
        }
        .asp-stf-tier-img {
            width: 20px;
            height: 20px;
        }
        .asp-stf-tier .asp-stf-tier-img {
            opacity: 0.5;
        }
        .asp-stf-tier.active .asp-stf-tier-img {
            opacity: 1;
        }
        .asp-stf-tier:hover .asp-stf-tier-img {
            filter: drop-shadow(0 0 2px gray);
        }
        .asp-stf-tier-icon {
            width: 20px;
            height: 20px;
            font-size: 20px;
            line-height: 20px;
            text-align: center;
        }
        .asp-stf-tier .asp-stf-tier-icon {
            opacity: 0.5;
        }
        .asp-stf-tier.active .asp-stf-tier-icon {
            opacity: 1;
        }
        .asp-stf-tier:hover .asp-stf-tier-icon {
            filter: drop-shadow(0 0 2px gray);
        }
        #swRightColumnBottomInner input {
            color: black;
        }
        #aspSettingsContainer .asp-settings-tile-table {
            width: 100%;
            border-collapse: collapse;
        }
        #aspSettingsContainer .asp-settings-tile-table td,
        #aspSettingsContainer .asp-settings-tile-table th {
            padding: 4px 8px 4px 0;
            vertical-align: middle;
        }
        #aspSettingsContainer .asp-settings-tile-table thead th {
            font-weight: bold;
        }
        #aspSettingsContainer .asp-settings-tile-table td:first-child,
        #aspSettingsContainer .asp-settings-tile-table th:first-child {
            white-space: nowrap;
        }
        #swRightColumnBottomInner #aspSettingsContainer .asp-settings-tile-table .asp-settings-tile-value input[type="text"] {
            width: 100%;
            max-width: 120px;
            min-width: 60px;
            box-sizing: border-box;
        }
        #aspSettingsContainer .asp-settings-checkbox-row input[type="checkbox"] {
            width: auto;
            margin-right: 5px;
        }
        #aspSettingsContainer h4 {
            margin: 15px 0 5px 0;
        }
        #aspSettingsContainer .asp-settings-h4-row {
            display: flex;
            align-items: center;
            gap: 6px;
            margin: 15px 0 5px 0;
        }
        #aspSettingsContainer .asp-settings-h4-row h4 {
            margin: 0;
        }
        #aspSettingsContainer .asp-settings-backup-row {
            display: flex;
            flex-wrap: wrap;
            gap: 8px;
            align-items: center;
            margin-bottom: 6px;
        }
        #aspSearchRow {
            display: flex;
            gap: 4px;
        }
        .asp-search-button {
            padding: 6px 10px;
        }
        .asp-search-summary {
            margin-top: 8px;
            font-size: 12px;
            line-height: 1.45;
        }
        .asp-search-summary-line {
            margin: 2px 0;
        }
        .asp-context-panel {
            margin-top: 12px;
            padding: 8px;
            border: 1px solid rgba(255, 255, 255, 0.12);
            border-radius: 4px;
        }
        .asp-context-name {
            font-size: 18px;
            font-weight: 700;
            line-height: 1.2;
            text-align: center;
            word-break: break-word;
            margin-bottom: 6px;
        }
        .asp-context-owned {
            display: flex;
            align-items: center;
            gap: 6px;
            font-size: 12px;
            margin: 0 30px 6px 30px;
        }
        .asp-context-owned-label {
            opacity: 0.75;
            flex: 0 0 auto;
        }
        .asp-progress {
            position: relative;
            flex: 1 1 auto;
            min-width: 60px;
            height: 14px;
            border-radius: 3px;
            background: var(--secondaryColor, #424242);
            overflow: hidden;
        }
        .asp-progress-bar {
            position: absolute;
            inset: 0 auto 0 0;
            width: 0%;
            background: var(--accentColor, #006ab7);
            transition: width .2s ease-out;
        }
        .asp-progress-text {
            position: absolute;
            inset: 0;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 11px;
            font-weight: 600;
            color: #ffffff;
            text-shadow: 0 0 2px rgba(0, 0, 0, 0.7);
            pointer-events: none;
        }
        .asp-context-owned-fraction {
            flex: 0 0 auto;
            font-variant-numeric: tabular-nums;
        }
        .asp-context-breakdown {
            display: grid;
            grid-template-columns: auto auto auto;
            justify-content: center;
            row-gap: 2px;
            column-gap: 6px;
            font-size: 12px;
        }
        .asp-breakdown-row {
            display: contents;
        }
        .asp-breakdown-icon {
            width: 16px;
            height: 16px;
            object-fit: contain;
            align-self: center;
            font-size: 14px;
            line-height: 16px;
            text-align: center;
        }
        .asp-breakdown-label {
            opacity: 0.85;
            align-self: center;
            word-break: break-word;
        }
        .asp-breakdown-fraction {
            font-variant-numeric: tabular-nums;
            align-self: center;
            text-align: right;
        }
        .asp-bulk-note {
            margin: 2px 0 8px 0;
            font-size: 11px;
            opacity: 0.75;
            line-height: 1.35;
        }
        #aspAvatarButtonRow {
            display: flex;
            justify-content: space-between;
            margin-bottom: 5px;
            padding: 0 10px;
        }
        #aspColorNames {
            padding: 0 10px 6px 10px;
            font-size: 12px;
            line-height: 1.3;
        }
        .asp-color-names-row {
            display: flex;
            gap: 8px;
        }
        .asp-color-names-label {
            opacity: 0.6;
        }
        .asp-goto-group {
            display: flex;
            align-items: center;
            gap: 4px;
        }
        .asp-goto-btn {
            width: 34px;
            padding: 6px 0;
        }
        .asp-randomize-options-caret-btn {
            padding-left: 10px;
            padding-right: 10px;
        }
        .asp-randomize-options-inner {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 3px 12px;
        }
        .aspRandLabel {
            margin: 0;
        }
        #aspBulkBuyRow {
            margin-top: 10px;
            flex-shrink: 0;
            width: 100%;
        }
        .asp-bulk-skin-list {
            max-height: 12rem;
            overflow-y: auto;
            text-align: left;
        }
        .asp-sw-warn {
            margin-top: 10px;
            font-size: 12px;
            color: #c0392b;
        }
        #swContentAvatarContainer .swAvatarTile.asp-search-hidden {
            display: none;
        }
        /* unhide event colors */
        .swAvatarTile.eventColor {
            opacity: 1;
        }
        /* bug fix for event colors being stuck at opacity 1 */
        .swAvatarTile.eventColor.storeFade {
            opacity: .5;
        }
        .swAvatarTile .asp-tile-wishlist-btn {
            position: absolute;
            left: 0;
            top: 0;
            z-index: 6;
            margin: 0;
            padding: 2px 0 0 4px;
            border: 0;
            background: transparent;
            color: inherit;
        }
        .swAvatarTile .asp-tile-wishlist-btn.wishlisted {
            color: #d9534f;
        }
        .asp-wishlist-sort-bar {
            display: flex;
            align-items: center;
            gap: 8px;
            flex-wrap: wrap;
        }
        .asp-wishlist-sort-label {
            margin: 0;
        }
        .asp-wishlist-sort-select {
            width: 140px;
            padding: 0 5px;
        }
        .asp-wishlist-sort-dir {
            flex: 0 0 auto;
            padding: 6px 10px;
        }
        #aspResonanceEstimate {
            display: flex;
            flex-direction: column;
            gap: 8px;
            padding: 8px 4px;
            font-size: 12px;
            font-variant-numeric: tabular-nums;
        }
        .asp-resonance-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
        }
        .asp-resonance-color {
            opacity: .8;
        }
        .asp-resonance-color:empty {
            display: none;
        }
        #aspViewResonanceTarget {
            flex: 0 0 auto;
            padding: 2px 7px;
            border: 1px solid currentColor;
            background: transparent;
            color: inherit;
            cursor: pointer;
        }
        #aspViewResonanceTarget:hover {
            opacity: .8;
        }
        #aspViewResonanceTarget[hidden] {
            display: none;
        }
        .asp-resonance-status {
            font-weight: 600;
        }
        .asp-resonance-plans {
            display: grid;
            gap: 5px;
        }
        .asp-resonance-plan {
            display: grid;
            grid-template-columns: minmax(0, 1fr) auto;
            align-items: baseline;
            gap: 1px 8px;
            padding: 5px 8px;
            background-color: var(--primaryColorContrast, #292929);
        }
        .asp-resonance-plans[hidden],
        .asp-resonance-plan[hidden] {
            display: none;
        }
        .asp-resonance-affordability {
            grid-column: 1 / -1;
            opacity: .85;
        }
        .asp-resonance-boosted .asp-resonance-cost {
            color: var(--accentColorContrast, #70b7ff);
        }
        #aspRollResonance {
            display: none;
            position: absolute;
            /* AMQ centers the circle and gives it a height of calc(70vh - 185px). */
            bottom: calc(50% + (70vh - 185px) / 2 + 14px);
            left: 50%;
            transform: translateX(-50%);
            padding: 4px 10px;
            border-radius: 4px;
            background: var(--primaryColorTransparent, #1b1b1b);
            font-size: 16px;
            font-weight: bold;
        }
        #swTicketRewardCenter:has(#swTicketRollExecuteContainer:not(.hide) #swTicketRollExecuteHoverInner:not(.disabled)) + #aspRollResonance {
            display: block;
        }
        #swContentAvatarContainer .asp-resonance-target-tile {
            outline: 2px solid var(--accentColorContrast, #4497ea);
            outline-offset: -2px;
        }
        .asp-wishlist-list {
            margin-top: 4px;
        }
        .asp-wishlist-empty {
            margin: 0;
            font-size: 12px;
        }
        .asp-wishlist-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            padding: 6px 4px;
            border-bottom: 1px solid rgba(0, 0, 0, 0.08);
        }
        .asp-wishlist-row-head {
            flex: 0 0 auto;
            width: 40px;
            height: 40px;
            border-radius: 4px;
            overflow: hidden;
            background: rgba(0, 0, 0, 0.08);
            cursor: pointer;
            pointer-events: auto;
        }
        .asp-wishlist-row-head--empty {
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 18px;
            cursor: default;
        }
        .asp-wishlist-row-head-img {
            width: 100%;
            height: 100%;
            object-fit: cover;
            display: block;
        }
        .asp-wishlist-row-text {
            flex: 1 1 auto;
            min-width: 0;
            display: flex;
            flex-direction: column;
            gap: 2px;
            font-size: 12px;
        }
        .asp-wishlist-name {
            font-weight: 600;
        }
        .asp-wishlist-color-wrap {
            display: inline-flex;
            align-items: center;
            gap: 5px;
        }
        .asp-wishlist-color {
            opacity: .7;
        }
        .asp-wishlist-tier-icon {
            width: 14px;
            height: 14px;
            object-fit: contain;
            flex-shrink: 0;
        }
        i.asp-wishlist-tier-icon {
            width: 14px;
            height: 14px;
            font-size: 14px;
            line-height: 14px;
            text-align: center;
        }
        .asp-wishlist-row-actions {
            flex: 0 0 auto;
            display: flex;
            align-items: center;
            gap: 4px;
            margin-right: 8px;
        }
        .asp-wishlist-row-actions .asp-wishlist-action-btn {
            width: 25px;
            height: 25px;
            padding: 0;
            box-sizing: border-box;
            display: flex;
            align-items: center;
            justify-content: center;
        }
        #aspWishlistList .asp-wishlist-buy:disabled {
            opacity: 0.5;
            cursor: default;
        }
        #aspHotkeyTable th:first-child {
            width: 1%;
        }
        #aspHotkeyTable .asp-hotkey-controls {
            display: grid;
            grid-template-columns: minmax(0, 1fr) 20px;
            align-items: center;
            gap: 6px;
        }
        #aspHotkeyTable button.hk-clear {
            padding: 0;
            border: 0;
            background: transparent;
            box-shadow: none;
            cursor: pointer;
        }
        #aspHotkeyTable button.hk-clear:hover {
            opacity: 0.7;
        }
        #aspHotkeyTable button.hk-input {
            overflow-wrap: anywhere;
            color: black;
            cursor: pointer;
            user-select: none;
        }
        #aspHotkeyTable button.hk-input.unset {
            color: gray;
        }
    `;
    if (avatarTileWidth) css += `
        .swAvatarTile {
            width: ${avatarTileWidth};
        }
    `;
    if (avatarTileGap) css += `
        #swContentAvatarContainer {
            column-gap: ${avatarTileGap};
        }
        .swAvatarTile {
            margin-bottom: ${avatarTileGap};
        }
    `;
    let style = document.getElementById("avatarStorePlusStyle");
    if (style) {
        style.textContent = css.trim();
    }
    else {
        style = document.createElement("style");
        style.id = "avatarStorePlusStyle";
        style.textContent = css.trim();
        document.head.appendChild(style);
    }
}

startScript();
