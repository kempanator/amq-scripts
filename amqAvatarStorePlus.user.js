// ==UserScript==
// @name         AMQ Avatar Store Plus
// @namespace    https://github.com/kempanator
// @version      0.15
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
let aspStoreColorCatalogRankMap = new Map();
let hotkeyController;

const hotkeyActions = {
    toggleStore: {
        label: "Toggle Avatar Store",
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

const WISHLIST_EMPTY_HTML = '<p class="aspWishlistEmpty">No skins saved yet. Click the heart on an avatar tile to save.</p>';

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
        github: "https://github.com/kempanator/amq-scripts/blob/main/amqAvatarStorePlus.user.js",
        install: "https://github.com/kempanator/amq-scripts/raw/main/amqAvatarStorePlus.user.js",
        openSettings: () => {
            if (!storeWindow.open) storeWindow.open = true;
            switchTab("aspSettings");
        },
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

// Build a single-choice row with the default option selected
function filterRowHtml(filter, label, options) {
    const buttons = ["All", ...options].map(option => {
        const active = option === "All" ? " active" : "";
        return `<button type="button" class="aspFilterOption${active}" value="${option.toLowerCase()}">${option}</button>`;
    });
    return /*html*/`
        <div class="aspFilterRow" data-filter="${filter}">
            <span class="aspFilterLabel">${label}</span>
            <div class="aspFilterOptions">${buttons.join('<span class="aspFilterSeparator">|</span>')}</div>
        </div>
    `;
}

// Use the same currency images and unique-skin icon for filters and wishlist entries
function tierIconHtml(tier, className) {
    const { icon, title } = TIER_MAP[tier];
    if (icon.type === "img") {
        return `<img class="${className}" src="${escapeHtml(icon.src)}" alt="" title="${escapeHtml(title)}" decoding="async">`;
    }
    return `<i class="${escapeHtml(icon.classes)} ${className}" title="${escapeHtml(title)}" aria-hidden="true"></i>`;
}

// Build the custom filters and keep AMQ's original filters available in Settings
function setupFilters() {
    const $top = $("#swRightColumnTop");
    const tierButtons = Object.entries(TIER_MAP).map(([tier, { title }]) => /*html*/`
        <button type="button" class="aspTierButton active" value="${tier}" title="${escapeHtml(title)}">
            ${tierIconHtml(tier, "aspTierIcon")}
        </button>
    `);
    $modernFilters = $(/*html*/`
        <div id="aspFilters">
            <div class="aspFilterHeader">
                <div class="aspFilterTitle">Filters</div>
                <span id="aspFilterCount"></span>
                <button type="button" id="aspResetFiltersButton" title="Reset filters to defaults">Reset</button>
            </div>
            ${filterRowHtml("ownership", "Ownership", ["Unlocked", "Locked"])}
            ${filterRowHtml("release", "Release", ["Available", "Unavailable"])}
            ${filterRowHtml("rotation", "Rotation", ["Limited", "Permanent"])}
            <div class="aspFilterRow" data-filter="costTier">
                <span class="aspFilterLabel">Cost tier</span>
                <div class="aspTierOptions">${tierButtons.join("")}</div>
            </div>
        </div>
    `);
    $legacyFilters = $('<div id="aspLegacyFilters"></div>');
    $top.children().appendTo($legacyFilters);
    $top.append($legacyFilters, $modernFilters);

    $("#aspResetFiltersButton").on("click", () => {
        $modernFilters.find(".aspFilterOption").removeClass("active");
        $modernFilters.find('.aspFilterOption[value="all"], .aspTierButton').addClass("active");
        applyAspStoreTopFilters();
    });
    $modernFilters.on("click", ".aspFilterOption", function () {
        $(this).addClass("active").siblings(".aspFilterOption").removeClass("active");
        applyAspStoreTopFilters();
    });
    $modernFilters.on("click", ".aspTierButton", function () {
        $(this).toggleClass("active");
        applyAspStoreTopFilters();
    });
}

// Mount the sidebar tabs around the original AMQ avatar panel
function setupPanels() {
    const $bottomInner = $("#swRightColumnBottomInner");
    const $avatarContainer = $('<div id="aspAvatarContainer" class="aspTabPanel" data-tab="aspAvatar"></div>');
    $bottomInner.children().not(".ps__scrollbar-x-rail, .ps__scrollbar-y-rail").appendTo($avatarContainer);
    const $tabs = $(/*html*/`
        <div id="aspTabs">
            <button type="button" id="aspAvatarTab" data-tab="aspAvatar">Avatar</button>
            <button type="button" id="aspSearchTab" data-tab="aspSearch">Search</button>
            <button type="button" id="aspWishlistTab" data-tab="aspWishlist">Wishlist</button>
            <button type="button" id="aspSettingsTab" data-tab="aspSettings">Settings</button>
        </div>
    `);
    const $searchContainer = $(/*html*/`
        <div id="aspSearchContainer" class="aspTabPanel aspPanel" data-tab="aspSearch">
            <label id="aspSearchRow">
                <i class="fa fa-search" aria-hidden="true"></i>
                <input type="search" id="aspSearchInput" placeholder="Search avatar list…" autocomplete="off" spellcheck="false">
            </label>
            <div id="aspSearchPager">
                <button type="button" id="aspSearchPreviousButton" title="Previous matching outfit (Shift+Enter)"><i class="fa fa-chevron-left" aria-hidden="true"></i></button>
                <span id="aspSearchPage"></span>
                <button type="button" id="aspSearchNextButton" title="Next matching outfit (Enter)"><i class="fa fa-chevron-right" aria-hidden="true"></i></button>
            </div>
            <div id="aspSearchMatches" class="aspRow"></div>
            <div id="aspContextPanel">
                <div id="aspContextName" class="aspSectionTitle"></div>
                <div class="aspRow">
                    <span>Owned</span>
                    <div class="aspProgress"><div id="aspContextProgressBar"></div></div>
                    <strong id="aspContextProgressText"></strong>
                    <span id="aspContextOwnedFraction"></span>
                </div>
                <div id="aspContextBreakdown" class="aspSection"></div>
            </div>
            <div class="aspSection">
                <div class="aspSectionTitle">Bulk buy</div>
                <div class="aspBulkNote">
                    Review matching skins on this page. Store filters and search apply.
                    <button type="button" id="aspBulkBuyButton"><i class="fa fa-shopping-cart" aria-hidden="true"></i> Review purchases</button>
                </div>
            </div>
        </div>
    `);
    const $wishlistContainer = $(/*html*/`
        <div id="aspWishlistContainer" class="aspTabPanel aspPanel" data-tab="aspWishlist">
            <div class="aspRow">
                <label for="aspWishlistSortMode">Sort by</label>
                <select id="aspWishlistSortMode">
                    <option value="catalog">Catalog order</option>
                    <option value="alpha">Alphabetical</option>
                    <option value="tier">Tier</option>
                </select>
                <button type="button" id="aspWishlistSortDirection" title="Ascending / descending">
                    <i class="fa fa-sort-amount-asc" aria-hidden="true"></i>
                </button>
            </div>
            <div id="aspWishlistEntries" class="aspSection"></div>
        </div>
    `);
    const $settingsContainer = $(/*html*/`
        <div id="aspSettingsContainer" class="aspTabPanel aspPanel" data-tab="aspSettings">
            <div class="aspInfoIdentity">
                <div class="aspInfoTitle">Avatar Store Plus</div>
                <div class="aspInfoMeta">By kempanator · v${GM_info.script.version}</div>
                <div class="aspInfoLinks">
                    <a href="https://github.com/kempanator/amq-scripts/blob/main/amqAvatarStorePlus.user.js" target="_blank" rel="noopener noreferrer"><i class="fa fa-github" aria-hidden="true"></i> GitHub</a>
                    <a href="https://github.com/kempanator/amq-scripts/raw/main/amqAvatarStorePlus.user.js" target="_blank" rel="noopener noreferrer"><i class="fa fa-download" aria-hidden="true"></i> Install</a>
                </div>
            </div>
            <div class="aspSection">
                <div class="aspSectionTitle">Store layout
                    <i id="aspLayoutHelp" class="fa fa-info-circle" aria-hidden="true"></i>
                </div>
                <label class="aspRow">Avatar tile width<input type="text" id="aspAvatarTileWidth" placeholder="Default"></label>
                <label class="aspRow">Avatar tile gap<input type="text" id="aspAvatarTileGap" placeholder="Default"></label>
                <label class="aspRow">Use legacy avatar filters
                    <input type="checkbox" id="aspLegacyFiltersToggle" title="Show the game's original checkbox filters in the store header">
                </label>
                <label class="aspRow">Hide filtered-out avatars
                    <input type="checkbox" id="aspHideFilteredAvatars" title="Hide outfit and color tiles that do not match the current filters instead of dimming them">
                </label>
            </div>
            <div class="aspSection">
                <div class="aspSectionTitle">Hotkeys</div>
                <table id="aspHotkeyTable"><tbody></tbody></table>
            </div>
            <div class="aspSection">
                <div class="aspSectionTitle">Script data</div>
                <div class="aspDataActions">
                    <button type="button" id="aspImportButton" title="Load wishlist and settings from a JSON file"><i class="fa fa-upload" aria-hidden="true"></i> Import</button>
                    <button type="button" id="aspExportButton" title="Download wishlist and settings as JSON"><i class="fa fa-download" aria-hidden="true"></i> Export</button>
                </div>
                <input type="file" id="aspImportFile" accept=".json" hidden>
            </div>
            <div class="aspSection">
                <div class="aspSectionTitle">Debug</div>
                <label class="aspRow">Log store tile info on click
                    <input type="checkbox" id="aspAvatarInfoLogging">
                </label>
                <label class="aspRow">Disable bulk purchases
                    <input type="checkbox" id="aspDisableBulkBuy" title="Log bulk purchases to the console without spending currency">
                </label>
            </div>
        </div>
    `);
    $bottomInner.prepend($tabs, $avatarContainer, $searchContainer, $wishlistContainer, $settingsContainer);
    $searchInput = $("#aspSearchInput");
    $wishlist = $("#aspWishlistEntries");
    $tabs.on("click", "button", event => switchTab(event.currentTarget.dataset.tab));
    switchTab("aspAvatar");
}

// Link the preview colors to their store pages and add the randomizer below them
function setupAvatarControls() {
    $(/*html*/`
        <div id="aspAvatarTools" class="aspPanel">
            <div id="aspColorNames" class="aspSection">
                <button type="button" id="aspFindAvatarButton" title="Find this avatar in the store">
                    <span class="aspColorLabel"><i class="fa fa-user" aria-hidden="true"></i> Avatar</span>
                    <span id="aspAvatarColor" class="aspColorName">—</span>
                    <i class="fa fa-search" aria-hidden="true"></i>
                </button>
                <button type="button" id="aspFindBackgroundButton" title="Find this background in the store">
                    <span class="aspColorLabel"><i class="fa fa-picture-o" aria-hidden="true"></i> Background</span>
                    <span id="aspBackgroundColor" class="aspColorName">—</span>
                    <i class="fa fa-search" aria-hidden="true"></i>
                </button>
            </div>
            <div class="aspRandomizeActions">
                <button type="button" id="aspRandomizeButton" title="Randomize selected parts using the store filters"><i class="fa fa-random" aria-hidden="true"></i> Randomize</button>
                <button type="button" id="aspRandomizeOptionsToggle" title="Randomize options"><i class="fa fa-caret-down" aria-hidden="true"></i></button>
            </div>
            <div id="aspRandomizeOptionsPanel">
                <label><input type="checkbox" id="aspRandomizeAvatar" checked> Avatar</label>
                <label><input type="checkbox" id="aspRandomizeBackground" checked> Background</label>
                <label><input type="checkbox" id="aspRandomizeAccessory"> Accessory</label>
            </div>
        </div>
    `).insertAfter("#swRightColumnActionButtonContainer");
    updateAspColorNames();
    $("#aspRandomizeOptionsPanel").hide();

    $("#aspRandomizeOptionsToggle").on("click", function () {
        $(this).find("i").toggleClass("fa-caret-down fa-caret-up");
        $("#aspRandomizeOptionsPanel").stop(true, true).slideToggle(100, () => storeWindow.avatarColumn.updateScroll());
    });
    $("#aspRandomizeOptionsPanel").on("change", function () {
        $("#aspRandomizeButton").prop("disabled", !this.querySelector(":checked"));
    });
    $("#aspRandomizeButton").on("click", () => randomizeSelectedParts());
    $("#aspFindAvatarButton").on("click", () => {
        const ad = storeWindow.avatarColumn.currentAvatar;
        if (!ad) return;
        const av = storeWindow.getAvatarFromAvatarId(ad.avatarId);
        if (av) openOutfitInStore(av.parentCharacter, av);
    });
    $("#aspFindBackgroundButton").on("click", () => {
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
    $("#aspBulkBuyButton").on("click", () => {
        bulkBuy(storeWindow.mainContainer.currentContent);
    });

    // Setup avatar search filter
    $searchInput.on("input", applyAvatarSearchFilter);
    $("#aspSearchPreviousButton").on("click", () => navigateOutfitPage(-1));
    $("#aspSearchNextButton").on("click", () => navigateOutfitPage(1));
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
    $("#aspWishlistSortDirection").on("click", () => {
        wishlistSort = { ...wishlistSort, ascending: !wishlistSort.ascending };
        saveSettings();
        syncWishlistSortUi();
        renderWishlist();
    });
    $wishlist.on("click", ".aspWishlistHead.clickAble", function () {
        const $row = $(this).closest(".aspWishlistRow");
        const avatarId = Number($row.data("avatar-id"));
        const colorId = Number($row.data("color-id"));
        openWishlistSkinInStore(avatarId, colorId);
    });
    $wishlist.on("click", ".aspWishlistBuyButton", function (e) {
        const $row = $(this).closest(".aspWishlistRow");
        const avatarId = Number($row.data("avatar-id"));
        const colorId = Number($row.data("color-id"));
        buyWishlistSkin(avatarId, colorId);
    });
    $wishlist.on("click", ".aspWishlistRemoveButton", function (e) {
        const $row = $(this).closest(".aspWishlistRow");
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
    addHoverHelp($("#aspLayoutHelp"), {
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
    $("#aspExportButton").on("click", () => {
        exportAvatarStorePlusData();
    });
    $("#aspImportButton").on("click", () => {
        $("#aspImportFile").click();
    });
    $("#aspImportFile").on("change", importAvatarStorePlusData);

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
    for (const { button, clear } of hotkeyController.editors.values()) {
        button.before(clear);
    }
    hotkeyController.start();
}

// Switches filter headers and applies the filters that are now visible
function applyAspStoreTopPanelsMode() {
    $legacyFilters.toggle(legacyAvatarStoreFilters);
    $modernFilters.toggle(!legacyAvatarStoreFilters);
    storeWindow.filterChangeEvent();
}

// Read the selected option for each filter and all enabled cost tiers
function readAspStoreTopFilterState() {
    const selected = filter => $modernFilters.find(`[data-filter="${filter}"] .aspFilterOption.active`).val();
    const tiers = $modernFilters.find(".aspTierButton.active").toArray();
    return {
        ownership: selected("ownership"),
        release: selected("release"),
        rotation: selected("rotation"),
        costTiers: new Set(tiers.map(button => Number(button.value))),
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
                if (a && a.avatarId !== b.avatarId) {
                    const source = av.outfitName === "Standard" ? av.avatarName : `${av.outfitName} ${av.avatarName}`;
                    bgText += ` (${source})`;
                }
            }
        }
    }
    $("#aspAvatarColor").text(avatarText);
    $("#aspBackgroundColor").text(bgText);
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
    $("#aspFilterCount").text(matchCount).attr("title", `${matchCount} skins match the current filters`);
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
    const classes = [...$tile[0].classList].filter((name) => name !== "aspSearchHidden");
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
        let $button = $tile.find(".aspWishlistToggle");
        const model = resolveStoreModelFromAvatarTile($tile);
        if (!$tile.hasClass("avatarTile") || $tile.hasClass("emoteLayout") || $tile.hasClass("previewTile") || !isAvatarSkinColorRow(model)) {
            $button.remove();
            return;
        }

        if (!$button.length) {
            $button = $(/*html*/`
                <button type="button" class="aspWishlistToggle clickAble">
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
    $wishlist.find(".aspWishlistRow").each(function () {
        const $row = $(this);
        const avatarId = Number($row.data("avatar-id"));
        const colorId = Number($row.data("color-id"));
        updateWishlistBuyButton($row, findStoreColorInCatalog(avatarId, colorId));
    });
}

// Disable a row's buy button when the skin cannot be bought
function updateWishlistBuyButton($row, color) {
    const reason = wishlistBuyBlockReason(color);
    $row.find(".aspWishlistBuyButton").prop("disabled", Boolean(reason)).attr("title", reason || "Buy this skin");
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
    // Mount the head after insertion so animated skins can use AvatarHeadDisplayHandler
    return /*html*/`
        <div class="aspWishlistRow" data-avatar-id="${avatarId}" data-color-id="${colorId}">
            <div class="aspWishlistHead"></div>
            <div class="aspWishlistDetails">
                <span title="Outfit + avatar">${escapeHtml(nameText)}</span>
                <span class="aspWishlistColorRow" title="Color">
                    ${tierIconHtml(storeColorTierBucket(c), "aspWishlistTierIcon")}<span class="aspWishlistColor">${escapeHtml(colorText)}</span>
                </span>
            </div>
            <div class="aspWishlistActions" role="group">
                <button type="button" class="aspWishlistBuyButton">
                    <i class="fa fa-shopping-cart" aria-hidden="true"></i>
                </button>
                <button type="button" class="aspWishlistRemoveButton" title="Remove from wishlist">
                    <i class="fa fa-trash" aria-hidden="true"></i>
                </button>
            </div>
        </div>
    `;
}

// Locate the row element for a given entry (used by attach/detach helpers)
function findWishlistRow(avatarId, colorId) {
    return $wishlist.find(`.aspWishlistRow[data-avatar-id="${avatarId}"][data-color-id="${colorId}"]`);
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
    const $btn = $("#aspWishlistSortDirection");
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
    const $head = $row.find(".aspWishlistHead");
    if (!c?.avatar) {
        $head.removeClass("clickAble").addClass("aspWishlistPlaceholder").attr("title", "Skin not in catalog").html('<i class="fa fa-user" aria-hidden="true"></i>');
        return;
    }
    $head.removeClass("aspWishlistPlaceholder").attr("title", "Open this skin in the store").addClass("clickAble");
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
        handler.displayAvatarImage(src, srcSet, { triggerLoad: true, defaultSizes: "46px" });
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
    if ($wishlist.find(".aspWishlistRow").length === 0) {
        $wishlist.html(WISHLIST_EMPTY_HTML);
    }
}

// Inserts one row in DOM order matching the current sort
function insertWishlistRowAtSortedPosition(avatarId, colorId) {
    const html = wishlistRowHtmlFromIds(avatarId, colorId);
    const color = findStoreColorInCatalog(avatarId, colorId);
    if ($wishlist.find(".aspWishlistEmpty").length) {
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
    $wishlist.find(".aspWishlistRow").each(function () {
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
            <div class="aspResonanceHeader">
                <div>
                    <div class="aspResonanceStatus"></div>
                    <div class="aspResonanceColor"></div>
                </div>
                <button type="button" id="aspViewResonanceButton" hidden>View skin</button>
            </div>
            <div class="aspResonancePlans" hidden>
                <div class="aspResonancePlan aspResonanceRegular">
                    <span>Regular rolls</span>
                    <strong class="aspResonanceCost"></strong>
                    <span class="aspResonanceAffordability"></span>
                </div>
                <div class="aspResonancePlan aspResonanceBoosted" hidden>
                    <span class="aspResonanceTokenUse"></span>
                    <strong class="aspResonanceCost"></strong>
                    <span class="aspResonanceAffordability"></span>
                </div>
            </div>
        </div>
    `).insertAfter("#swResonanceProgressBarContainer");

    const targetPoints = document.querySelector("#swResonancePointTarget");
    const refreshRollPreview = setupResonanceRollPreview(rollSelector);

    $panel.find("#aspViewResonanceButton").on("click", () => {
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
        bindGameListener(event, refresh, { afterClient: true });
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
    $panel.find(".aspResonanceColor").text(capitalizeMajorWords(color?.name ?? ""));
    $panel.find("#aspViewResonanceButton").prop("hidden", !color);

    const pointsLeft = goal - resonance.currentPoints;
    const status = describeResonanceTarget(target, goal);
    $panel.find(".aspResonanceStatus").text(status);
    const showPlans = active && goal > 0 && pointsLeft > 0;
    $panel.find(".aspResonancePlans").prop("hidden", !showPlans);
    if (!showPlans) return;

    const { ONE_ROLL_PRICE: ticketCost, ONE_ROLL_TOKEN_PRICE: tokenCost } = rollSelector;
    renderResonancePlan($panel.find(".aspResonanceRegular"), pointsLeft * ticketCost);
    const boostedRolls = Math.min(Math.floor(pointsLeft / 2), Math.floor(storeWindow.avatarTokens / tokenCost));
    const showBoosted = matchingPools.length > 0 && boostedRolls > 0;
    const $boosted = $panel.find(".aspResonanceBoosted").prop("hidden", !showBoosted);
    if (showBoosted) {
        const tokens = boostedRolls * tokenCost;
        $boosted.find(".aspResonanceTokenUse").text(`With ${tokens} avatar ${tokens === 1 ? "token" : "tokens"}`);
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
    $plan.find(".aspResonanceCost").text(`${tickets} tickets`);
    const $affordability = $plan.find(".aspResonanceAffordability");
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
    const $preview = $(/*html*/`<div id="aspResonancePreview"></div>`).insertAfter("#swTicketRewardCenter");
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
        const $row = $('<div class="aspBreakdownRow"></div>');
        if (row.title) $row.attr("title", row.title);
        if (row.icon?.type === "img") {
            $('<img class="aspBreakdownIcon" alt="">').attr("src", row.icon.src).appendTo($row);
        }
        else if (row.icon?.type === "fa") {
            $(`<i class="${row.icon.classes} aspBreakdownIcon" aria-hidden="true"></i>`).appendTo($row);
        }
        else {
            $('<span class="aspBreakdownIcon"></span>').appendTo($row);
        }
        $('<span class="aspBreakdownLabel"></span>').text(row.label).appendTo($row);
        const percent = row.total ? row.owned / row.total * 100 : 0;
        $('<div class="aspProgress"><div></div></div>').appendTo($row).children().css("width", percent + "%");
        $('<span class="aspBreakdownFraction"></span>').text(`${row.owned} / ${row.total}`).appendTo($row);
        $container.append($row);
    }
}

// Refreshes match counts, page indicator, nav button enabled state, and the context (name + owned + breakdown) panel
function updateSearchPanel() {
    const query = normalizeSearchQuery($searchInput.val());
    const { pages, matchCount } = readCatalogSearch(query);
    const $tiles = $("#swContentAvatarContainer .swAvatarTile");

    // Matches / skins line (catalog totals respect current top filters via inFilter)
    const here = query ? $tiles.not(".aspSearchHidden").length : $tiles.length;
    $("#aspSearchMatches").html(`<span>${query ? "Matches" : "Skins"}</span><span>${here} here · ${matchCount} in store</span>`);

    // Page line
    const index = pages.findIndex((p) => p.avatar.$topIcon.hasClass("selected"));
    const current = index >= 0 ? index + 1 : "–";
    $("#aspSearchPage").html(`Page <b>${current}</b> / <b>${pages.length || 0}</b>`);

    // Prev/Next enabled state
    $("#aspSearchPreviousButton, #aspSearchNextButton").prop("disabled", !pages.length);

    // Context: name + owned bar + breakdown
    const ctx = readSearchContext();
    $("#aspContextName").text(ctx.name);
    const pct = ctx.total > 0 ? Math.round((ctx.owned / ctx.total) * 100) : 0;
    $("#aspContextProgressBar").css("width", `${pct}%`);
    $("#aspContextProgressText").text(`${pct}%`);
    $("#aspContextOwnedFraction").text(`${ctx.owned} / ${ctx.total}`);
    renderContextBreakdown(ctx.breakdown);
}

// Filter skin and outfit tiles using catalog data, and other store tiles using their rendered text
function applyAvatarSearchFilter() {
    const query = normalizeSearchQuery($searchInput.val());
    const $tiles = $("#swContentAvatarContainer .swAvatarTile");
    if (!query) {
        $tiles.removeClass("aspSearchHidden");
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
        $tile.toggleClass("aspSearchHidden", !matches);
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
    return `<ul class="aspBulkSkinList">${rows.join("")}</ul>`;
}

// Confirm and unlock the matching skins on a single outfit page
async function bulkBuy(content) {
    const $buyButton = $("#aspBulkBuyButton");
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
                + (dryRun ? '<p class="aspBulkWarning">Dry run. No currency will be spent.</p>' : ""),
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
    const randAvatar = $("#aspRandomizeAvatar").prop("checked");
    const randBg = $("#aspRandomizeBackground").prop("checked");
    const randAccessory = $("#aspRandomizeAccessory").prop("checked");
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
    const wasWishlist = $("#aspWishlistTab").hasClass("selected");
    $("#aspTabs button").removeClass("selected").filter(`[data-tab="${tabKey}"]`).addClass("selected");
    $tabRoot.children(".aspTabPanel").hide().filter(`[data-tab="${tabKey}"]`).show();
    $tabRoot.scrollTop(0);
    if (tabKey === "aspSearch") updateSearchPanel();
    storeWindow.avatarColumn.updateScroll();
    // Wishlist animations only change when entering or leaving the tab
    const isWishlist = tabKey === "aspWishlist";
    if (isWishlist !== wasWishlist) {
        const method = isWishlist ? "handleDisplayed" : "handleDetatched";
        $wishlist?.find(".aspWishlistRow").each(function () {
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

        // All matches intentionally run, including while typing and on repeated keydowns
        for (const [action, definition] of this.entries) {
            const binding = this.bindings[action];
            if (!binding.key || binding.key !== key) continue;
            if (binding.ctrl !== event.ctrlKey) continue;
            if (binding.alt !== event.altKey) continue;
            if (binding.shift !== event.shiftKey) continue;
            if (definition.enabled && !definition.enabled()) continue;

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
            const controls = document.createElement("td");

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
            row.append(label, controls);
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
        /* Sidebar tabs and shared controls */
        #aspTabs, .aspPanel {
            color: var(--textColor, #eee);
            font-size: 13px;
            line-height: 1.4;
        }
        #aspTabs, #aspSearchPager, .aspRandomizeActions, .aspDataActions {
            display: flex;
        }
        #aspTabs, #aspSearchPager, .aspSection, .aspSectionTitle {
            background: var(--primaryColorContrast, #292929);
        }
        #aspTabs button, .aspPanel button {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 6px;
            padding: 0 8px;
            min-height: 32px;
            border: 0;
            background: transparent;
            font: inherit;
            cursor: pointer;
        }
        #aspTabs button {
            flex: 1;
            height: 37px;
            padding: 0;
            opacity: .8;
        }
        #aspTabs button.selected {
            background: var(--primaryColor, #1b1b1b);
            box-shadow: inset 0 -3px var(--accentColor, #006ab7);
            opacity: 1;
        }
        #aspTabs button:not(.selected):hover,
        .aspPanel button:where(:not(.hk-input, .aspRandomizeActions button, #aspBulkBuyButton)):enabled:is(:hover, :focus-visible) {
            background: var(--secondaryColor, #424242);
            color: var(--accentColorContrast, #80c7ff);
            opacity: 1;
        }
        .aspPanel button:disabled {
            opacity: .45;
            cursor: default;
        }
        .aspPanel [hidden], #aspResonanceEstimate [hidden] {
            display: none;
        }
        .aspPanel {
            padding: 10px;
            font-variant-numeric: tabular-nums;
        }
        .aspPanel label {
            margin: 0;
            font-weight: normal;
        }
        .aspPanel label:has(input[type="checkbox"]) {
            cursor: pointer;
        }
        .aspPanel input[type="checkbox"] {
            width: 14px;
            height: 14px;
            margin: 0;
            flex: none;
            accent-color: var(--accentColor, #006ab7);
        }
        .aspPanel :is(input[type="text"], input[type="search"], select, .hk-input) {
            min-height: 33px;
            min-width: 0;
            padding: 6px 8px;
            border: 0;
            background: var(--primaryColor, #1b1b1b);
            color: inherit;
            font: inherit;
        }
        .aspPanel input::placeholder {
            color: inherit;
            opacity: .7;
        }
        .aspSection + .aspSection {
            margin-top: 10px;
        }
        .aspSectionTitle, .aspRow, .aspBreakdownRow, .aspWishlistRow {
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 8px 10px;
            overflow-wrap: anywhere;
        }
        .aspSectionTitle {
            font-size: 14px;
            font-weight: bold;
        }
        .aspRow {
            justify-content: space-between;
        }
        .aspSection > * + *, #aspHotkeyTable tr {
            border-top: 1px solid color-mix(in srgb, currentColor 12%, transparent);
        }

        /* Avatar and background tools */
        #aspAvatarTools {
            padding: 0 0 10px;
        }
        #aspColorNames button {
            display: grid;
            grid-template-columns: 116px minmax(0, 1fr) 16px;
            gap: 7px;
            width: 100%;
            padding: 0 10px 0 0;
            text-align: left;
            overflow-wrap: anywhere;
        }
        .aspColorLabel {
            display: flex;
            align-items: center;
            align-self: stretch;
            gap: 6px;
            padding-left: 8px;
            font-size: 12px;
            color: var(--textColor, #eee);
            background: var(--primaryColor, #1b1b1b);
            clip-path: polygon(0 0, 100% 0, calc(100% - 20px) 100%, 0 100%);
        }
        .aspColorName {
            padding: 6px 0;
        }
        #aspColorNames i {
            width: 14px;
            text-align: center;
            font-size: 13px;
        }
        #aspColorNames .fa-search {
            color: color-mix(in srgb, var(--accentColor, #006ab7), var(--accentColorContrast, #80c7ff));
        }
        .aspRandomizeActions {
            margin: 8px 10px 0;
            overflow: hidden;
            font-size: 14px;
            background: color-mix(in srgb, var(--accentColor, #006ab7) 85%, var(--primaryColor, #1b1b1b));
        }
        #aspAvatarTools .aspRandomizeActions button:enabled:is(:hover, :focus-visible) {
            background: var(--accentColor, #006ab7);
        }
        #aspRandomizeButton {
            flex: 1;
            /* Extend beneath the angled toggle without shifting the label. */
            margin-right: -12px;
            padding-right: 20px;
        }
        #aspRandomizeOptionsToggle {
            background: inherit;
            width: 53px;
            margin-right: -12px;
            padding-right: 15px;
            transform: skewX(-35.5deg);
            border-left: 2px solid var(--primaryColor, #1b1b1b);
        }
        #aspRandomizeOptionsToggle i {
            transform: skewX(35.5deg);
        }
        #aspRandomizeOptionsPanel {
            display: flex;
            flex-wrap: wrap;
            justify-content: space-between;
            gap: 5px;
            padding: 9px 10px 0;
            font-size: 12px;
        }
        #aspRandomizeOptionsPanel label {
            display: inline-flex;
            align-items: center;
            gap: 4px;
        }

        /* Search and ownership breakdown */
        #aspSearchRow {
            display: flex;
            align-items: center;
            padding-left: 10px;
            background: var(--primaryColor, #1b1b1b);
        }
        #aspSearchInput, #aspWishlistSortMode {
            flex: 1;
        }
        #aspSearchInput:focus {
            outline: none;
            box-shadow: none;
        }
        #aspSearchPager {
            align-items: center;
            justify-content: space-between;
            margin-top: 10px;
        }
        #aspSearchPager button {
            width: 42px;
        }
        #aspSearchMatches, .aspBulkNote {
            font-size: 12px;
        }
        #aspSearchMatches {
            padding: 10px 0;
            opacity: .8;
        }
        #aspContextPanel {
            margin-bottom: 14px;
        }
        .aspProgress {
            flex: 1;
            height: 7px;
            background: var(--secondaryColor, #424242);
        }
        .aspProgress > div {
            height: 100%;
            background: var(--accentColor, #006ab7);
        }
        .aspBreakdownRow .aspProgress {
            flex: 0 1 64px;
            height: 5px;
        }
        .aspBreakdownIcon, .aspWishlistTierIcon {
            flex: none;
            width: 16px;
            height: 16px;
            object-fit: contain;
            line-height: 16px;
            text-align: center;
        }
        .aspBreakdownIcon {
            font-size: 14px;
        }
        .aspBreakdownLabel, .aspWishlistDetails {
            flex: 1;
            min-width: 0;
        }
        .aspBreakdownFraction {
            min-width: 42px;
            text-align: right;
        }
        .aspBulkNote {
            padding: 10px;
        }
        #aspBulkBuyButton {
            margin-top: 9px;
            width: 100%;
            min-height: 36px;
            background: var(--accentColor, #006ab7);
            font-size: 14px;
        }
        #aspBulkBuyButton:enabled:hover {
            filter: brightness(1.15);
        }

        /* Wishlist */
        #aspWishlistContainer > .aspRow {
            padding: 0 0 10px;
        }
        #aspWishlistSortDirection {
            background: var(--primaryColorContrast, #292929);
            width: 34px;
        }
        .aspWishlistEmpty {
            margin: 0;
            padding: 16px 10px;
            text-align: center;
        }
        .aspWishlistRow {
            min-height: 64px;
            padding: 8px;
        }
        .aspWishlistHead {
            width: 46px;
            height: 46px;
            flex: none;
            border-radius: 50%;
            overflow: hidden;
            background: var(--primaryColor, #1b1b1b);
        }
        /* AMQ disables pointer events when the avatar display mounts. */
        .aspWishlistHead.clickAble {
            pointer-events: auto;
        }
        .aspWishlistPlaceholder {
            display: grid;
            place-items: center;
            font-size: 18px;
        }
        .aspWishlistColorRow, .aspWishlistActions {
            display: flex;
            align-items: center;
        }
        .aspWishlistColorRow {
            margin-top: 4px;
            gap: 6px;
            font-size: 12px;
        }
        .aspWishlistColor {
            opacity: .8;
        }
        .aspWishlistActions button {
            width: 30px;
            font-size: 15px;
        }

        /* Settings and hotkeys */
        #aspLayoutHelp {
            flex: none;
            padding: 0 3px;
            cursor: pointer;
            opacity: .7;
        }
        #aspLayoutHelp:hover {
            opacity: 1;
        }
        .aspInfoIdentity {
            padding-bottom: 12px;
            text-align: center;
        }
        .aspInfoTitle {
            font-size: 18px;
            font-weight: normal;
        }
        .aspInfoMeta {
            opacity: .8;
            font-size: 12px;
        }
        .aspInfoLinks {
            display: flex;
            justify-content: center;
            gap: 15px;
            margin-top: 5px;
        }
        #aspSettingsContainer input[type="text"], #aspHotkeyTable button {
            min-height: 27px;
            padding: 3px 6px;
            text-align: center;
        }
        #aspSettingsContainer input[type="text"] {
            width: 84px;
        }
        .aspDataActions {
            gap: 2px;
            padding: 10px;
        }
        .aspDataActions button {
            background: var(--secondaryColor, #424242);
            flex: 1;
        }
        #aspHotkeyTable {
            width: 100%;
            table-layout: fixed;
            border-collapse: collapse;
        }
        #aspHotkeyTable td {
            padding: 6px 10px;
            vertical-align: middle;
            overflow-wrap: anywhere;
        }
        #aspHotkeyTable td:first-child {
            padding-right: 0;
        }
        #aspHotkeyTable td:last-child {
            text-align: right;
        }
        #aspHotkeyTable button {
            vertical-align: middle;
            font-size: 12px;
        }
        #aspHotkeyTable .hk-input {
            min-width: 78px;
            max-width: calc(100% - 24px);
            overflow-wrap: anywhere;
        }
        #aspHotkeyTable .hk-input:is(.recording, :hover, :focus-visible) {
            color: var(--accentColorContrast, #80c7ff);
        }
        .aspPanel .aspWishlistRemoveButton:enabled:hover, #aspHotkeyTable .hk-clear:hover {
            color: var(--dangerColor, #d9534f);
        }
        /* Store header and filters */
        #swRightColumnTop {
            overflow: hidden;
        }
        #aspLegacyFilters > h1 {
            margin: -2px 0 2px 67px;
        }
        #aspLegacyFilters .swFilterColumn {
            transform: translateX(-40px);
        }
        #aspFilters {
            font-size: 12px;
        }
        .aspFilterHeader, .aspFilterRow, .aspFilterOptions, .aspTierOptions {
            display: flex;
            align-items: center;
        }
        .aspFilterHeader {
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 12px;
            margin: 4px 0 2px 50px;
            line-height: 1;
        }
        .aspFilterTitle {
            font-size: 20px;
            font-weight: bold;
        }
        #aspFilterCount, .aspFilterLabel {
            font-weight: bold;
            opacity: .7;
        }
        :where(#aspFilters) button {
            margin: 0;
            padding: 0;
            border: 0;
            background: transparent;
            cursor: pointer;
        }
        #aspResetFiltersButton {
            flex-shrink: 0;
            margin-right: 55px;
            font-size: 11px;
            opacity: .7;
        }
        /* Follow the slope of AMQ's store header. */
        .aspFilterRow {
            gap: 6px;
        }
        .aspFilterRow[data-filter="ownership"] {
            margin: 5px 0 0 30px;
        }
        .aspFilterRow[data-filter="release"] {
            margin: 3px 0 0 18px;
        }
        .aspFilterRow[data-filter="rotation"] {
            margin: 3px 0 0 5px;
        }
        .aspFilterRow[data-filter="costTier"] {
            margin: 2px 0 0 -10px;
        }
        .aspFilterOptions, .aspTierOptions {
            flex: 1 1 auto;
            min-width: 0;
            flex-wrap: wrap;
            gap: 0 3px;
        }
        .aspFilterSeparator {
            color: rgba(255, 255, 255, .25);
            user-select: none;
            pointer-events: none;
            padding: 0 1px;
        }
        .aspFilterOption {
            border-radius: 2px;
            padding: 1px 3px;
            line-height: 1.2;
            opacity: .7;
        }
        #aspResetFiltersButton:hover, .aspFilterOption:hover {
            opacity: 1;
        }
        .aspFilterOption.active {
            padding: 2px 5px;
            background: var(--accentColor, #006ab7);
            font-weight: bold;
            opacity: 1;
        }
        .aspTierOptions {
            gap: 4px;
        }
        .aspTierButton {
            display: inline-flex;
            padding: 2px;
            border-radius: 2px;
            line-height: 0;
        }
        .aspTierIcon {
            width: 20px;
            height: 20px;
            font-size: 20px;
            line-height: 20px;
            text-align: center;
            opacity: .5;
        }
        .aspTierButton.active .aspTierIcon {
            opacity: 1;
        }
        .aspTierButton:hover .aspTierIcon {
            filter: drop-shadow(0 0 2px gray);
        }

        /* Bulk purchase dialog */
        .aspBulkSkinList {
            max-height: 12rem;
            overflow-y: auto;
            text-align: left;
        }
        .aspBulkWarning {
            margin-top: 10px;
            font-size: 12px;
            color: #c0392b;
        }

        /* Store tiles */
        #swContentAvatarContainer {
            padding-top: 135px;
        }
        #swContentAvatarContainer .swAvatarTile.aspSearchHidden {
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
        .swAvatarTile .aspWishlistToggle {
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
        .swAvatarTile .aspWishlistToggle.wishlisted {
            color: #d9534f;
        }

        /* Resonance estimates and roll preview */
        #aspResonanceEstimate {
            display: flex;
            flex-direction: column;
            gap: 8px;
            padding: 8px 4px;
            font-size: 12px;
            font-variant-numeric: tabular-nums;
        }
        .aspResonanceHeader {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
        }
        .aspResonanceColor {
            opacity: .8;
        }
        .aspResonanceColor:empty {
            display: none;
        }
        #aspViewResonanceButton {
            flex: 0 0 auto;
            padding: 2px 7px;
            border: 1px solid currentColor;
            background: transparent;
            color: inherit;
            cursor: pointer;
        }
        #aspViewResonanceButton:hover {
            opacity: .8;
        }
        .aspResonanceStatus {
            font-weight: bold;
        }
        .aspResonancePlans {
            display: grid;
            gap: 5px;
        }
        .aspResonancePlan {
            display: grid;
            grid-template-columns: minmax(0, 1fr) auto;
            align-items: baseline;
            gap: 1px 8px;
            padding: 5px 8px;
            background-color: var(--primaryColorContrast, #292929);
        }
        .aspResonanceAffordability {
            grid-column: 1 / -1;
            opacity: .85;
        }
        .aspResonanceBoosted .aspResonanceCost {
            color: var(--accentColorContrast, #70b7ff);
        }
        #aspResonancePreview {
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
        #swTicketRewardCenter:has(#swTicketRollExecuteContainer:not(.hide) #swTicketRollExecuteHoverInner:not(.disabled)) + #aspResonancePreview {
            display: block;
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
    if (!style) {
        style = document.createElement("style");
        style.id = "avatarStorePlusStyle";
        document.head.appendChild(style);
    }
    style.textContent = css.trim();
}

startScript();
