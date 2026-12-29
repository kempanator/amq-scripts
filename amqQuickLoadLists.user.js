// ==UserScript==
// @name         AMQ Quick Load Lists
// @namespace    https://github.com/kempanator
// @version      0.32
// @description  Save and load anime lists and AMQ custom list presets
// @author       kempanator
// @match        https://*.animemusicquiz.com/*
// @grant        none
// @require      https://github.com/joske2865/AMQ-Scripts/raw/master/common/amqScriptInfo.js
// @downloadURL  https://github.com/kempanator/amq-scripts/raw/main/amqQuickLoadLists.user.js
// @updateURL    https://github.com/kempanator/amq-scripts/raw/main/amqQuickLoadLists.user.js
// ==/UserScript==

/*
How to open the window:
    bottom right gear icon > click "Load Lists"
*/

"use strict";
if (typeof Listener === "undefined") return;

let $modal;
let loadingLibrary = false;
let previewListId = null;
let savedLists;
let autoUpdateOnLogin;  //current list in game settings, not this script
let hotkeyController;
let pendingListLoad = null;
let $listBody;
let $editTable;

const storageKey = "quickLoadLists";
const listLoadTimeoutMs = 30000;
const customModes = ["Disable", "Custom List", "Include", "Exclude"];
const noChangeLabel = "No change";
const modeHints = [
    "Ignore the custom list",
    "Use only the selected custom list",
    "Add these shows to your imported list",
    "Exclude these shows from song selection"
];
const listProviders = {
    anilist: {
        name: "AniList",
        shortName: "ANI",
        commandType: "ANILIST",
        profileUrl: "https://anilist.co/user/",
        usernameSelector: "#aniListUserNameInput",
        lastUpdateSelector: "#aniListLastUpdateDate",
        updateEvent: "aniListLastUpdate update"
    },
    myanimelist: {
        name: "MyAnimeList",
        shortName: "MAL",
        commandType: "MAL",
        profileUrl: "https://myanimelist.net/profile/",
        usernameSelector: "#malUserNameInput",
        lastUpdateSelector: "#malLastUpdateDate",
        updateEvent: "malLastUpdate update"
    },
    kitsu: {
        name: "Kitsu",
        shortName: "KIT",
        commandType: "KITSU",
        profileUrl: "https://kitsu.io/users/",
        usernameSelector: "#kitsuUserNameInput",
        lastUpdateSelector: "#kitsuLastUpdated",
        updateEvent: "kitsuLastUpdate update"
    },
    animeoshi: {
        name: "AnimeOshi",
        shortName: "OSH",
        commandType: "ANIME_OSHI",
        profileUrl: "https://animeoshi.com/profile/",
        usernameSelector: "#animeOshiUserNameInput",
        lastUpdateSelector: "#animeOshiLastUpdateDate",
        updateEvent: "animeOshiLastUpdate update"
    }
};
const listStatuses = {
    watching: { label: "W", title: "Watching", command: "watching", selector: "#includeWatchingCheckbox" },
    completed: { label: "C", title: "Completed", command: "completed", selector: "#includeCompletedCheckbox" },
    hold: { label: "H", title: "On hold", command: "on hold", selector: "#includeOnHoldCheckbox" },
    dropped: { label: "D", title: "Dropped", command: "dropped", selector: "#includeDroppedCheckbox" },
    planning: { label: "P", title: "Planning", command: "planning", selector: "#includePlanningCheckbox" }
};
const hotkeyActions = {
    qllWindow: {
        label: "Open Quick Load Lists",
        defaultBinding: { key: "Q", ctrl: false, alt: true, shift: false },
        run: toggleWindow
    },
    animeListModal: {
        label: "Open Anime List settings",
        run: openAnimeListSettings
    },
    customLists: {
        label: "Open AMQ Lists",
        run: () => {
            switchTab("qllCustom");
            openModal();
        }
    },
    removeList: {
        label: "Clear active list",
        run: clearCurrentLists
    }
};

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
    savedLists = settings.savedLists;
    autoUpdateOnLogin = settings.autoUpdateOnLogin;
    hotkeyController = new HotkeyController({
        actions: hotkeyActions,
        savedBindings: settings.hotKeys,
        onChange: saveSettings
    });
}

// Build the AMQ modal and connect the native list settings
function setup() {
    cacheGameControls();
    applyStyles();
    createSettingsModal();
    createGameSettingsControls();
    bindModalControls();
    bindGameListeners();
    bindAnimeListInputs();
    bindCustomListControls();
    bindEditRowDragEvents();
    hotkeyController.renderTable(document.querySelector("#qllHotkeyTable tbody"));
    hotkeyController.start();
    updateSettingsControls();
    renderSavedLists();
    renderEditTable();
    switchTab("qllUse");
    if (autoUpdateOnLogin) updateCurrentList();
    registerScriptInfo();
}

// Cache native controls after AMQ has initialized them
function cacheGameControls() {
    for (const provider of Object.values(listProviders)) {
        provider.$username = $(provider.usernameSelector);
        provider.$lastUpdate = $(provider.lastUpdateSelector);
    }
    for (const status of Object.values(listStatuses)) {
        status.$checkbox = $(status.selector);
    }
}

// Keep the editor mounted so switching tabs preserves unsaved changes
function createSettingsModal() {
    $modal = $(/*html*/`
        <div class="modal fade tab-modal" id="qllSettingsModal" tabindex="-1" role="dialog">
            <div class="modal-dialog" role="document">
                <div class="modal-content">
                    <div class="modal-header">
                        <button type="button" class="close" data-dismiss="modal">×</button>
                        <h4 class="modal-title">Quick Load Lists</h4>
                    </div>
                    <div id="qllTabContainer" class="tabContainer">
                        <div class="tab clickAble" data-tab="qllUse">
                            <h5>Use</h5>
                        </div>
                        <div class="tab clickAble" data-tab="qllEdit">
                            <h5>Edit</h5>
                        </div>
                        <div class="tab clickAble" data-tab="qllCustom">
                            <h5>AMQ Lists</h5>
                        </div>
                        <div class="tab clickAble" data-tab="qllSettings">
                            <h5>Settings</h5>
                        </div>
                        <div id="qllInfoTab" class="tab clickAble right" data-tab="qllInfo" title="Script info">
                            <h5><i class="fa fa-info-circle" aria-hidden="true"></i></h5>
                        </div>
                    </div>
                    <div class="modal-body">
                        ${useTabMarkup()}
                        ${editTabMarkup()}
                        ${customTabMarkup()}
                        ${settingsTabMarkup()}
                        ${infoTabMarkup()}
                    </div>
                    <div class="modal-footer">
                        <div id="qllCurrent"></div>
                        <button type="button" class="btn btn-default btn-sm" id="qllNativeSettings" title="Open the Anime List tab in AMQ settings">
                            <i class="fa fa-cog" aria-hidden="true"></i> AMQ Anime List
                        </button>
                        <button type="button" class="btn btn-danger btn-sm" id="qllClear" title="Clear active list">
                            <i class="fa fa-trash" aria-hidden="true"></i> Clear
                        </button>
                    </div>
                </div>
            </div>
        </div>
    `).appendTo("#gameContainer");
    $listBody = $("#qllTable tbody");
    $editTable = $("#qllEditTable");
}

// Separate the saved provider table from AMQ's live custom list controls
function useTabMarkup() {
    return /*html*/`
        <div class="tabSection" data-tab="qllUse">
            <div class="qllSettingsPanel qllTablePanel">
                <table id="qllTable">
                    <thead>
                        <tr>
                            <th>Username</th>
                            <th>List</th>
                            <th>Status</th>
                            <th>Comment</th>
                            <th>AMQ preset</th>
                            <th></th>
                        </tr>
                    </thead>
                    <tbody></tbody>
                </table>
                <div id="qllEmpty" class="qllEmpty">
                    <button type="button" class="qllFlat" id="qllFirstList">+ Add a saved list</button>
                </div>
            </div>
            <div class="qllSettingsPanel">
                <h4>
                    AMQ Custom List
                    <button type="button" class="qllFlat qllRight" id="qllManage">
                        Manage <i class="fa fa-chevron-right" aria-hidden="true"></i>
                    </button>
                </h4>
                <div class="qllLine" id="qllCustomControls">
                    <select id="qllActiveCustom" title="Active AMQ custom list"></select>
                    <div id="qllModes" class="qllModeButtons"></div>
                </div>
            </div>
        </div>
    `;
}

// Keep list changes in the draft until Save is clicked
function editTabMarkup() {
    return /*html*/`
        <div class="tabSection" data-tab="qllEdit">
            <div class="qllSettingsPanel">
                <h4>
                    Saved lists
                    <button type="button" class="qllFlat qllRight" id="qllAdd">
                        <i class="fa fa-plus" aria-hidden="true"></i> Add list
                    </button>
                </h4>
                <div id="qllEditTable"></div>
            </div>
            <div class="qllActions">
                <button type="button" class="btn btn-default btn-sm" id="qllCancel">Cancel</button>
                <button type="button" class="btn btn-primary btn-sm" id="qllSave">Save changes</button>
            </div>
        </div>
    `;
}

// Management actions operate on the native Song Library rather than local presets
function customTabMarkup() {
    return /*html*/`
        <div class="tabSection" data-tab="qllCustom">
            <div class="qllSettingsPanel">
                <h4>
                    Song Library <small id="qllCustomCount"></small>
                    <button type="button" class="qllFlat qllRight" id="qllImportCode">
                        <i class="fa fa-upload" aria-hidden="true"></i> Import code
                    </button>
                    <button type="button" class="qllFlat" id="qllCreate">
                        <i class="fa fa-plus" aria-hidden="true"></i> Create
                    </button>
                </h4>
                <div id="qllCustomEmpty" class="qllEmpty">No AMQ custom lists</div>
                <div id="qllCustomBrowser" hidden>
                    <div id="qllCustomLists"></div>
                    <div id="qllCustomPreview">
                        <div class="qllPreviewTitle">
                            <h3 id="qllPreviewName"></h3>
                            <button type="button" class="qllFlat" data-custom="rename" title="Rename list">
                                <i class="fa fa-pencil" aria-hidden="true"></i>
                            </button>
                        </div>
                        <div id="qllPreviewCount"></div>
                        <div id="qllPreviewModes" class="qllModeButtons"></div>
                        <div id="qllEntries"></div>
                        <div class="qllPreviewActions">
                            <button type="button" class="qllFlat" data-custom="share">
                                <i class="fa fa-share-alt" aria-hidden="true"></i> Share code
                            </button>
                            <button type="button" class="qllFlat" data-custom="library" title="Open in Song Library">
                                <i class="fa fa-external-link" aria-hidden="true"></i> Song Library
                            </button>
                            <button type="button" class="qllFlat qllRight qllTrash" data-custom="delete">
                                <i class="fa fa-trash" aria-hidden="true"></i> Delete
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `;
}

// Place preferences and script backups beside the shared hotkey editor
function settingsTabMarkup() {
    return /*html*/`
        <div class="tabSection" data-tab="qllSettings">
            <div class="qllSettingsColumns">
                <div class="qllSettingsPanel">
                    <h4>General</h4>
                    <label class="qllLine">
                        <input id="qllAutoUpdateOnLogin" type="checkbox">
                        Refresh current provider on login
                    </label>
                    <div class="qllLine">
                        <button type="button" class="btn btn-default btn-sm" id="qllImport" title="Import saved lists and settings from a JSON backup">Import</button>
                        <button type="button" class="btn btn-default btn-sm" id="qllExport" title="Download saved lists and settings as a JSON backup">Export</button>
                        <input id="qllImportFile" type="file" accept=".json" hidden>
                    </div>
                </div>
                <div class="qllSettingsPanel">
                    <h4>Hotkeys</h4>
                    <table id="qllHotkeyTable"><tbody></tbody></table>
                </div>
            </div>
        </div>
    `;
}

// Match the script identity and project links in Custom Song List Game
function infoTabMarkup() {
    const repo = "https://github.com/kempanator/amq-scripts";
    return /*html*/`
        <div class="tabSection" data-tab="qllInfo">
            <div class="qllSettingsPanel qllInfoIdentity">
                <i class="fa fa-list-ul" aria-hidden="true"></i>
                <div>
                    <div class="qllInfoTitle">Quick Load Lists</div>
                    <div class="qllInfoMeta">By kempanator · v${GM_info.script.version}</div>
                </div>
                <div class="qllInfoLinks">
                    <a target="_blank" rel="noopener" href="${repo}/blob/main/amqQuickLoadLists.user.js">
                        <i class="fa fa-github" aria-hidden="true"></i> GitHub
                    </a>
                    <a target="_blank" rel="noopener" href="${repo}/raw/main/amqQuickLoadLists.user.js">
                        <i class="fa fa-download" aria-hidden="true"></i> Install
                    </a>
                </div>
            </div>
        </div>
    `;
}

// Open Quick Load Lists from the Anime List tab or the settings menu
function createGameSettingsControls() {
    $("<button>", {
        id: "qllOpenButton",
        type: "button",
        html: `Quick Load Lists Script <i class="fa fa-chevron-right" aria-hidden="true"></i>`
    }).on("click", openModal).appendTo("#settingsAnimeListContainer");
    $("#optionListSettings").before(
        $("<li>", { class: "clickAble", text: "Load Lists" }).on("click", openModal)
    );
}

// Finish the Bootstrap transition before showing another modal
function afterClose($dialog, next) {
    if ($dialog.hasClass("in")) {
        $dialog.one("hidden.bs.modal", next).modal("hide");
    }
    else {
        next();
    }
}

// Open from the AMQ settings page without stacking two backdrops
function openModal() {
    afterClose($("#settingModal"), () => $modal.modal("show"));
}

// Toggle the helper without resetting the selected tab
function toggleWindow() {
    if ($modal.hasClass("in")) {
        $modal.modal("hide");
    }
    else {
        openModal();
    }
}

// Open AMQ's native anime list settings
function openAnimeListSettings() {
    afterClose($modal, () => {
        $("#settingModal").modal("show");
        options.selectTab("settingsAnimeListContainer", $("#smAnimeListTab"));
    });
}

// Select a tab without rebuilding the rest of the modal
function switchTab(tabKey) {
    hotkeyController.cancelRecording();
    $modal.find(".tab").removeClass("selected");
    $modal.find(`.tab[data-tab="${tabKey}"]`).addClass("selected");
    $modal.find(".tabSection").hide();
    $modal.find(`.tabSection[data-tab="${tabKey}"]`).show();
    $modal.find(".modal-body").scrollTop(0);
    if (tabKey === "qllCustom" && $modal.is(":visible")) renderCustomLists();
}

// Bind once to static controls and delegate actions on saved rows
function bindModalControls() {
    $modal.on("show.bs.modal", refreshCustomData);
    // Match AMQ Settings so SweetAlert inputs outside the modal can keep focus.
    $modal.on("shown.bs.modal", () => {
        $(document).off("focusin.modal");
        if ($("#qllCustomBrowser").is(":visible")) scrollToCustomPreview();
    });
    $modal.on("hide.bs.modal", () => hotkeyController.cancelRecording());
    $("#qllTabContainer").on("click", ".tab[data-tab]", function () {
        switchTab(this.dataset.tab);
    });
    $("#qllNativeSettings").on("click", openAnimeListSettings);
    $("#qllClear").on("click", clearCurrentLists);
    $("#qllManage").on("click", () => {
        previewListId = activeCustom()?.customListId ?? previewListId;
        switchTab("qllCustom");
    });
    $("#qllFirstList").on("click", () => {
        switchTab("qllEdit");
        if (!$editTable.children().length) addDraft();
    });
    $("#qllAdd").on("click", addDraft);
    $("#qllSave").on("click", saveEditedLists);
    $("#qllCancel").on("click", () => {
        renderEditTable();
        switchTab("qllUse");
    });
    $listBody.on("click", ".qllLoadListButton", function () {
        const $row = $(this).closest(".qllRow");
        const list = $row.data("list");
        if ($row.hasClass("selected")) deactivateList(list);
        else loadList(list);
    });
    $editTable.on("click", "button[data-edit-action]", handleEditRowAction);
    $editTable.on("change", ".type, .qllPresetMode", function () {
        updateDraftControls($(this).closest(".qllEditRow"));
    });
    $("#qllAutoUpdateOnLogin").on("change", function () {
        autoUpdateOnLogin = this.checked;
        saveSettings();
    });
    $("#qllImport").on("click", () => $("#qllImportFile").trigger("click"));
    $("#qllExport").on("click", exportSettings);
    $("#qllImportFile").on("change", function () {
        importSettings(this);
    });
}

// Resolve a saved ID against the current account, including after a rename
function findCustom(id) {
    return customListHandler.customListMap.get(id);
}

// Library selection and the anime list used for song selection are independent
function activeCustom() {
    return customListHandler.sortedLists.find(list => list.$entryAnimeList.hasClass("selected"));
}

// A mixed list cannot be used as the player's anime list, even with zero songs
function fillCustomOptions($select, id, emptyText) {
    $select.empty().append(new Option(emptyText, ""));
    for (const list of customListHandler.sortedLists) {
        const suffix = list.onlyAnime ? list.entryCount : "Song pool only";
        const option = new Option(`${list.name} · ${suffix}`, list.customListId);
        $(option).data("id", list.customListId);
        option.disabled = !list.onlyAnime;
        $select.append(option);
    }
    if (id != null && !findCustom(id)) {
        const missing = new Option("Unavailable list #" + id, id);
        $(missing).data("id", id);
        missing.disabled = true;
        $select.append(missing);
    }
    $select[0].value = id ?? "";
}

// Read the original ID type from AMQ's map, retaining missing IDs in drafts
function selectedId(select) {
    return $(select.selectedOptions[0]).data("id") ?? null;
}

// Update only the live controls when AMQ's native selection changes
function refreshCustomSelection() {
    const active = activeCustom();
    const mode = customListHandler.customListAnimeList.currentMode;
    $("#qllActiveCustom").val(active?.customListId ?? "");
    $("#qllModes button").each(function () {
        const id = Number(this.dataset.mode);
        $(this).toggleClass("selected", mode === id);
        this.disabled = id !== 0 && !active?.onlyAnime;
    });
    refreshPreviewModes(active, mode);
    refreshListSelection();
}

// Mark the active list independently of the list being previewed
function refreshPreviewModes(active, mode) {
    $("#qllCustomLists button").each(function () {
        const playing = mode > 0 && $(this).data("list") === active;
        $(this).find(".fa-check").prop("hidden", !playing);
    });
    $("#qllPreviewModes button").each(function () {
        const id = Number(this.dataset.mode);
        const selected = active?.customListId === previewListId && mode === id;
        $(this).toggleClass("selected", selected);
        this.title = selected ? "Turn off active list" : modeHints[id];
    });
}

// Rebuild options when the library changes, preserving unsaved editor values
function refreshCustomData() {
    fillCustomOptions($("#qllActiveCustom"), activeCustom()?.customListId, "No list");
    $editTable.find(".qllPresetList").each(function () {
        const id = selectedId(this);
        fillCustomOptions($(this), id, "Select list");
    });
    renderSavedLists();
    refreshCustomSelection();
    if ($("#qllTabContainer .selected").data("tab") === "qllCustom") renderCustomLists();
}

// Use AMQ's own entry handler and mode updater for all selection changes
function applyCustom(id, mode) {
    const list = findCustom(id);
    if (mode > 0 && !list?.onlyAnime) return false;
    if (mode > 0 && list !== activeCustom()) {
        list.$entryAnimeList.triggerHandler("click");
    }
    customListHandler.customListAnimeList.updateMode(mode);
    refreshCustomSelection();
    return true;
}

// Disable custom list mode and deselect the list without deleting it from the library
function clearCustomSelection() {
    customListHandler.customListAnimeList.updateMode(0);
    if (activeCustom()) $("#smCustomListNoListEntry").triggerHandler("click");
    refreshCustomSelection();
}

// Connect native server updates and manager actions
function bindCustomListControls() {
    for (const [mode, label] of customModes.entries()) {
        const $button = $("<button>", {
            type: "button",
            text: label,
            "data-mode": mode,
            title: modeHints[mode]
        }).appendTo("#qllModes");
        if (mode > 0) {
            $button.clone()
                .text(mode === 1 ? "Use only" : label)
                .prepend($("<i>", { class: "fa fa-check", "aria-hidden": "true" }))
                .appendTo("#qllPreviewModes");
        }
    }
    $("#qllModes").on("click", "button", function () {
        applyCustom(activeCustom()?.customListId, Number(this.dataset.mode));
    });
    $("#qllActiveCustom").on("change", function () {
        const list = findCustom(selectedId(this));
        if (!list?.onlyAnime) return clearCustomSelection();
        list.$entryAnimeList.triggerHandler("click");
        refreshCustomSelection();
    });
    $("#qllCreate").on("click", () => promptCustomList("create"));
    $("#qllImportCode").on("click", () => promptCustomList("import"));
    $("#qllCustomLists").on("click", "button", function () {
        showCustomPreview($(this).data("list"));
    });
    $("#qllPreviewModes").on("click", "button", function () {
        if ($(this).hasClass("selected")) clearCustomSelection();
        else applyCustom(previewListId, Number(this.dataset.mode));
    });
    $("#qllCustomPreview").on("click", "[data-custom]", handleCustomAction);
    for (const event of ["new custom list", "custom list imported"]) {
        bindGameListener(event, payload => {
            if (payload.description) previewListId = payload.description.id;
            refreshCustomData();
        }, { afterClient: true });
    }
    bindGameListener("delete custom list", refreshCustomData, { afterClient: true });
    $("#smCustomListEntriesContainer, #smCustomListNoListEntry, .smCustomListModeOption").on("click", () => {
        queueMicrotask(refreshCustomSelection);
    });
}

// Show only the counts that describe this list
function customListCounts(list) {
    const counts = [];
    if (list.animeMap.size) counts.push(list.animeMap.size + " anime");
    if (list.songMap.size) counts.push(list.songMap.size + (list.songMap.size === 1 ? " song" : " songs"));
    return counts.join(" · ") || "Empty list";
}

// Rebuild the index while keeping the preview on the same list after a rename
function renderCustomLists() {
    const lists = customListHandler.sortedLists;
    const $index = $("#qllCustomLists").empty();
    $("#qllCustomCount").text(`${lists.length} / ${customListHandler.MAX_LIST_COUNT}`);
    $("#qllCustomEmpty").prop("hidden", lists.length > 0);
    $("#qllCustomBrowser").prop("hidden", !lists.length);
    if (!lists.length) {
        previewListId = null;
        $("#qllEntries").empty();
        return;
    }
    for (const list of lists) {
        const $button = $(/*html*/`
            <button type="button" class="qllFlat qllCustomList">
                <i class="fa fa-fw ${list.onlyAnime ? "fa-tv" : "fa-music"}" aria-hidden="true"></i>
                <span><strong></strong><small></small></span>
                <i class="fa fa-check" title="Active list" aria-hidden="true" hidden></i>
            </button>
        `).data("list", list);
        $button.find("strong").text(list.name);
        $button.find("small").text(customListCounts(list));
        $index.append($button);
    }
    showCustomPreview(findCustom(previewListId) ?? activeCustom() ?? lists[0]);
}

// Browse a list without changing AMQ's active selection or mode
function showCustomPreview(list) {
    previewListId = list.customListId;
    const $index = $("#qllCustomLists");
    $index.children().each(function () {
        $(this).toggleClass("selected", $(this).data("list") === list);
    });
    $("#qllPreviewName").text(list.name);
    $("#qllPreviewCount").text(customListCounts(list) + (list.onlyAnime ? "" : " · Song pool only"));
    $("#qllPreviewModes").prop("hidden", !list.onlyAnime);
    refreshPreviewModes(activeCustom(), customListHandler.customListAnimeList.currentMode);
    loadPreviewEntries(list);
    scrollToCustomPreview();
}

// Move only the list index when the preview is outside its visible area
function scrollToCustomPreview() {
    const index = document.getElementById("qllCustomLists");
    const selected = index.querySelector(".selected");
    const bottom = selected.offsetTop + selected.offsetHeight;
    if (selected.offsetTop < index.scrollTop) {
        index.scrollTop = selected.offsetTop;
    }
    else if (bottom > index.scrollTop + index.clientHeight) {
        index.scrollTop = bottom - index.clientHeight;
    }
}

// Apply management actions to the preview, leaving share and delete prompts to AMQ
function handleCustomAction(event) {
    const list = findCustom(previewListId);
    switch (event.currentTarget.dataset.custom) {
        case "rename":
            promptCustomList("rename", list);
            break;
        case "share":
            list.$shareButton.triggerHandler("click");
            break;
        case "delete":
            list.$deleteButton.triggerHandler("click");
            break;
        case "library":
            openSongLibrary(list);
            break;
    }
}

// Share a single cache request and resolve whichever list is open when it completes
function loadPreviewEntries(list) {
    const $entries = $("#qllEntries").empty().scrollTop(0);
    if (!list.entryCount) {
        $entries.text("Empty list");
        return;
    }
    if (libraryCacheHandler.currentMasterId !== null) {
        renderEntries($entries, list);
        return;
    }
    $entries.text("Loading Song Library…");
    if (loadingLibrary) return;
    loadingLibrary = true;
    libraryCacheHandler.getCache(() => {
        loadingLibrary = false;
        const current = findCustom(previewListId);
        if (current?.entryCount) renderEntries($entries, current);
    });
}

// Build the sorted preview off-screen and keep library titles as plain text
function renderEntries($entries, list) {
    const entries = [];
    for (const id of list.animeMap.keys()) {
        const anime = libraryCacheHandler.getCachedAnime(id);
        entries.push({ icon: "tv", text: anime?.mainName || "Anime #" + id });
    }
    for (const id of list.songMap.keys()) {
        const song = libraryCacheHandler.getCachedAnnSongEntry(id);
        const anime = song && libraryCacheHandler.getCachedAnime(song.annId);
        entries.push({
            icon: "music",
            text: song ? song.songEntry.name : "Song #" + id,
            detail: song ? `${song.songEntry.artist.name} · ${anime.mainName}` : ""
        });
    }
    entries.sort((a, b) => a.text.localeCompare(b.text));
    const fragment = document.createDocumentFragment();
    for (const entry of entries) {
        const $title = $("<span>", { text: entry.text });
        if (entry.detail) $title.append($("<small>", { text: entry.detail }));
        $("<div>").append(
            $("<i>", { class: "fa fa-" + entry.icon, "aria-hidden": "true" }),
            $title
        ).appendTo(fragment);
    }
    $entries.empty().append(fragment);
}

// Create, rename or import a list through AMQ's Song Library commands
async function promptCustomList(action, list) {
    const manager = customListHandler;
    if (!list && manager.customListMap.size >= manager.MAX_LIST_COUNT) {
        manager.displayMaxListReachedMessage();
        return;
    }
    const importing = action === "import";
    const titles = { create: "Create anime-only list", rename: "Rename list", import: "Import AMQ list" };
    const result = await Swal.fire({
        title: titles[action],
        input: "text",
        inputPlaceholder: importing ? "Share code" : "List name",
        inputValue: list?.name || "",
        inputAttributes: importing ? {} : { maxlength: "30" },
        showCancelButton: true,
        confirmButtonText: importing ? "Import" : "Save",
        inputValidator: text => text.trim() ? undefined : "Enter a value."
    });
    if (!result.isConfirmed) return;
    const value = result.value.trim();
    let data;
    if (importing) {
        data = { shareCode: value };
    }
    else if (list) {
        if (value === list.name || !findCustom(list.customListId)) return;
        list.name = value;
        if (manager.activeCustomList === list) manager.$listNameInput.val(value);
        data = { customListId: list.customListId, newName: value };
        refreshCustomData();
    }
    else {
        data = { name: value, animeOnly: true };
    }
    socket.sendCommand({ type: "customList", command: action + " list", data });
}

// Avoid closing an active game to navigate to the Song Library
function openSongLibrary(list) {
    const view = viewChanger.getCurrentView();
    if (view !== "main" && view !== "expandLibrary") {
        messageDisplayer.displayMessage("Open the Song Library from the main menu.");
        return;
    }
    afterClose($modal, () => {
        if (view === "expandLibrary") {
            customListHandler.displayList(list);
            return;
        }
        const observer = new MutationObserver(() => {
            if (viewChanger.getCurrentView() !== "expandLibrary") return;
            observer.disconnect();
            if (findCustom(list.customListId)) customListHandler.displayList(list);
        });
        observer.observe(document.querySelector("#loadingScreen"), { attributes: true, attributeFilter: ["class"] });
        viewChanger.changeView("expandLibrary");
    });
}

// Track completed list updates and refresh after AMQ applies provider changes
function bindGameListeners() {
    bindGameListener("anime list update result", handleListUpdateResult);
    for (const provider of Object.values(listProviders)) {
        bindGameListener(provider.updateEvent, refreshListSelection, { afterClient: true });
    }
}

// Refresh the list selection when native username or status inputs change
function bindAnimeListInputs() {
    for (const provider of Object.values(listProviders)) {
        provider.$username.on("change", refreshListSelection);
    }
    for (const status of Object.values(listStatuses)) {
        status.$checkbox.on("change", refreshListSelection);
    }
}

// Bind a game event, optionally waiting for AMQ's synchronous handlers to finish
function bindGameListener(eventName, handler, { afterClient = false } = {}) {
    const callback = afterClient
        ? data => queueMicrotask(() => handler(data))
        : handler;

    new Listener(eventName, callback).bindListener();
}

// Reflect loaded or imported preferences in their controls
function updateSettingsControls() {
    $("#qllAutoUpdateOnLogin").prop("checked", autoUpdateOnLogin);
}

// Register script information for the installed userscripts menu
function registerScriptInfo() {
    AMQ_addScriptData({
        name: "Quick Load Lists",
        author: "kempanator",
        version: GM_info.script.version,
        link: "https://github.com/kempanator/amq-scripts/raw/main/amqQuickLoadLists.user.js",
        description: `
            <p>Save and load anime lists and AMQ custom list presets</p>
            <p>Select "Load Lists" from the bottom right gear menu.</p>
        `
    });
}

// Render saved entries without discarding a request already in flight
function renderSavedLists() {
    $listBody.empty().append(savedLists.map(createSavedListRow));
    $("#qllEmpty").toggle(!savedLists.length);
    refreshLoadingIndicators();
    refreshListSelection();
}

// Keep comments and account names as text, never interpolated HTML
function createSavedListRow(list) {
    const $row = $("<tr>", { class: "qllRow" }).data("list", list);
    const custom = findCustom(list.customListId);
    const standalone = list.type === "amq";
    const name = standalone ? custom?.name || "Unavailable list" : list.username;
    const $load = $("<button>", {
        type: "button",
        class: "qllFlat qllLoadListButton",
        text: name
    });
    $row.append($("<td>").append($load));
    const $statuses = $("<td>");
    if (standalone) {
        $row.append($("<td>").text("AMQ"));
        $statuses.text("—");
    }
    else {
        const provider = listProviders[list.type];
        const $link = $("<a>", {
            href: provider.profileUrl + encodeURIComponent(list.username),
            target: "_blank",
            rel: "noopener noreferrer",
            text: provider.shortName
        });
        $row.append($("<td>").append($link));
        const $flags = $("<div>", { class: "qllFlags" }).appendTo($statuses);
        for (const [key, status] of Object.entries(listStatuses)) {
            $("<span>", {
                text: status.label,
                title: status.title + (list[key] ? " included" : " excluded")
            }).toggleClass("included", list[key]).appendTo($flags);
        }
    }
    const $preset = $("<td>", { class: "qllPresetLabel" });
    if (list.customMode > 0 && !custom?.onlyAnime) {
        $preset.text(custom ? "Song pool only" : "Missing AMQ list").addClass("qllWarning");
    }
    else if (list.customMode > 0 && !standalone) {
        $preset.text(customModes[list.customMode] + " · " + custom.name);
    }
    else {
        $preset.text(list.customMode === -1 ? noChangeLabel : customModes[list.customMode]);
    }
    $row.append($statuses, $("<td>").text(list.comment), $preset);
    $row.append(/*html*/`
        <td>
            <button type="button" class="qllFlat qllLoadListButton">
                <i class="fa fa-play qllLoadIcon" aria-hidden="true"></i>
                <i class="fa fa-spinner fa-spin qllLoadingSpinner hidden" aria-hidden="true"></i>
            </button>
        </td>
    `);
    return $row;
}

// Rebuild editable rows after startup, cancellation or an import
function renderEditTable() {
    $editTable.empty().append(savedLists.map(createEditRow));
}

// Include every status and leave the active AMQ list unchanged by default
function addDraft() {
    const list = {
        username: "",
        type: "anilist",
        comment: "",
        customMode: -1,
        customListId: null
    };
    for (const key of Object.keys(listStatuses)) {
        list[key] = true;
    }
    const $row = createEditRow(list).appendTo($editTable);
    $row.find(".username").trigger("focus");
}

// Build an editable provider row with optional custom list settings
function createEditRow(list) {
    const $row = $(/*html*/`
        <div class="qllEditRow">
            <button type="button" class="qllFlat qllGrip" draggable="true" title="Drag or use arrow keys to reorder"></button>
            <div class="qllDraftFields">
                <input class="username" type="text" placeholder="Username">
                <select class="type" title="Provider"></select>
                <div class="qllStatusButtons"></div>
                <input class="comment" type="text" placeholder="Comment">
                <button type="button" class="qllFlat qllPresetToggle" data-edit-action="preset">
                    <i class="fa fa-list-ul" aria-hidden="true"></i>
                </button>
            </div>
            <button type="button" class="qllFlat qllTrash" data-edit-action="delete" title="Remove saved row">
                <i class="fa fa-trash" aria-hidden="true"></i>
            </button>
            <div class="qllPresetFields" style="display: none">
                <label>AMQ list <select class="qllPresetMode"></select></label>
                <select class="qllPresetList" title="AMQ custom list"></select>
            </div>
        </div>
    `);
    $row.find(".username").val(list.username);
    $row.find(".comment").val(list.comment);
    const $type = $row.find(".type");
    for (const [type, provider] of Object.entries(listProviders)) {
        $type.append(new Option(provider.name, type));
    }
    $type.append(new Option("AMQ only", "amq")).val(list.type);

    const $statuses = $row.find(".qllStatusButtons");
    for (const [key, status] of Object.entries(listStatuses)) {
        $("<button>", {
            type: "button",
            "data-edit-action": "status",
            "data-status": key,
            "data-enabled": String(list[key]),
            title: status.title,
            text: status.label
        }).appendTo($statuses);
    }
    const $mode = $row.find(".qllPresetMode");
    $mode.append(new Option(noChangeLabel, -1));
    for (const [id, name] of customModes.entries()) {
        $mode.append(new Option(name, id));
    }
    $mode.val(list.type === "amq" ? -1 : list.customMode);
    fillCustomOptions($row.find(".qllPresetList"), list.customListId, "Select list");
    updateDraftControls($row);
    return $row;
}

// Use the same list selector inline for AMQ-only rows and in the optional provider preset
function updateDraftControls($row) {
    const standalone = $row.find(".type").val() === "amq";
    const $list = $row.find(".qllPresetList");
    if (standalone !== $row.hasClass("qllStandalone")) {
        $row.toggleClass("qllStandalone", standalone);
        setPresetExpanded($row, false);
        if (standalone) $list.prependTo($row.find(".qllDraftFields"));
        else $list.appendTo($row.find(".qllPresetFields"));
    }
    const mode = Number($row.find(".qllPresetMode").val());
    $list.prop("hidden", !standalone && mode <= 0);
    $row.find(".qllPresetToggle").attr("title", "AMQ preset · " + (customModes[mode] ?? noChangeLabel));
}

// Finish any pending slide before changing the preset editor's visibility
function setPresetExpanded($row, expanded, duration = 0) {
    $row.toggleClass("qllExpanded", expanded);
    const $fields = $row.find(".qllPresetFields").stop(true, true);
    if (expanded) $fields.slideDown(duration);
    else $fields.slideUp(duration);
}

// Move one draft at a time while retaining focus on the six-dot grip
function moveDraft(event) {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    event.stopPropagation();
    const row = event.currentTarget.closest(".qllEditRow");
    const upwards = event.key === "ArrowUp";
    const sibling = upwards ? row.previousElementSibling : row.nextElementSibling;
    if (!sibling) return;
    if (upwards) sibling.before(row);
    else sibling.after(row);
    event.currentTarget.focus();
    row.scrollIntoView({ block: "nearest" });
}

// Reorder drafts with a drag handle while leaving form controls interactive
function bindEditRowDragEvents() {
    let drag = null;
    $editTable.on("keydown", ".qllGrip", moveDraft);
    $editTable.on("dragstart", ".qllGrip", event => {
        const row = $(event.currentTarget).closest(".qllEditRow")[0];
        drag = { row, nextSibling: row.nextSibling, dropped: false };
        const transfer = event.originalEvent.dataTransfer;
        transfer.effectAllowed = "move";
        transfer.setData("text/plain", "quick-load-list");
        transfer.setDragImage(row, 0, row.offsetHeight / 2);
        row.classList.add("qllDragging");
    });
    $editTable.on("dragover", event => {
        if (!drag) return;
        event.preventDefault();
        event.originalEvent.dataTransfer.dropEffect = "move";
        const targetRow = $(event.target).closest(".qllEditRow")[0];
        if (!targetRow || targetRow === drag.row) return;
        const bounds = targetRow.getBoundingClientRect();
        const belowMiddle = event.originalEvent.clientY > bounds.top + bounds.height / 2;
        const insertBefore = belowMiddle ? targetRow.nextSibling : targetRow;
        $editTable[0].insertBefore(drag.row, insertBefore);
    });
    $editTable.on("drop", event => {
        if (!drag) return;
        event.preventDefault();
        drag.dropped = true;
    });
    $editTable.on("dragend", ".qllGrip", () => {
        if (!drag.dropped) {
            $editTable[0].insertBefore(drag.row, drag.nextSibling);
        }
        drag.row.classList.remove("qllDragging");
        drag = null;
    });
}

// Update only the draft containing the clicked control
function handleEditRowAction(event) {
    const button = event.currentTarget;
    const $row = $(button).closest(".qllEditRow");
    switch (button.dataset.editAction) {
        case "delete":
            $row.remove();
            break;
        case "preset":
            setPresetExpanded($row, !$row.hasClass("qllExpanded"), 140);
            break;
        case "status":
            button.dataset.enabled = String(button.dataset.enabled !== "true");
            break;
    }
}

// Validate each draft before replacing any saved presets
function saveEditedLists() {
    const drafts = [];
    for (const row of $editTable.children().toArray()) {
        const $row = $(row);
        const type = $row.find(".type").val();
        const username = type === "amq" ? "" : $row.find(".username").val().trim();
        const customMode = type === "amq" ? 1 : Number($row.find(".qllPresetMode").val());
        const customListId = customMode > 0 ? selectedId($row.find(".qllPresetList")[0]) : null;
        if (type !== "amq" && !username) {
            $row.find(".username").trigger("focus");
            messageDisplayer.displayMessage("Enter a username for each provider.");
            return;
        }
        if (customMode > 0 && !findCustom(customListId)?.onlyAnime) {
            if (type !== "amq") setPresetExpanded($row, true);
            $row.find(".qllPresetList").trigger("focus");
            messageDisplayer.displayMessage("Choose an available anime-only list.");
            return;
        }
        const list = {
            username,
            type,
            customMode,
            customListId,
            comment: $row.find(".comment").val()
        };
        for (const key of Object.keys(listStatuses)) {
            list[key] = $row.find(`[data-status="${key}"]`).attr("data-enabled") === "true";
        }
        drafts.push(list);
    }
    savedLists = drafts;
    $editTable.children(".qllExpanded").each(function () {
        setPresetExpanded($(this), false);
    });
    renderSavedLists();
    saveSettings();
    switchTab("qllUse");
}

// Match providers and included statuses, ignoring the comment
function providerMatches(first, second) {
    return first.type === second.type &&
        first.username.trim().toLowerCase() === second.username.trim().toLowerCase() &&
        Object.keys(listStatuses).every(key => first[key] === second[key]);
}

// Synchronize the selection and effective source summary with AMQ's native state
function refreshListSelection() {
    const active = activeCustom();
    const mode = customListHandler.customListAnimeList.currentMode;
    const statuses = {};
    for (const [key, status] of Object.entries(listStatuses)) {
        statuses[key] = status.$checkbox.prop("checked");
    }
    $listBody.children().each(function () {
        const $row = $(this);
        const list = $row.data("list");
        const provider = listProviders[list.type];
        const providerMatch = !provider || providerMatches(list, {
            ...statuses,
            type: list.type,
            username: provider.$username.val()
        });
        const customMatch = list.customMode === -1 || (
            list.customMode === mode && (!mode || (active?.onlyAnime && active.customListId === list.customListId))
        );
        const selected = providerMatch && customMatch;
        $row.toggleClass("selected", selected);
        $row.find(".qllLoadListButton").attr("title", selected ? "Turn off active list" : "Load preset");
        $row.find(".qllLoadIcon").toggleClass("fa-check", selected).toggleClass("fa-play", !selected);
    });

    const accounts = [];
    for (const provider of Object.values(listProviders)) {
        const username = provider.$username.val().trim();
        if (username) accounts.push(provider.name + ": " + username);
    }
    let summary = accounts.join(", ") || "No provider";
    if (active?.onlyAnime && mode === 1) {
        summary = "AMQ: " + active.name;
    }
    else if (active?.onlyAnime && mode > 1) {
        summary += (mode === 2 ? " + " : " − ") + active.name;
    }
    $("#qllCurrent").text(summary);
}

// Send the same update command for loading, refreshing, or removing a provider list
function sendListUpdate(type, username) {
    socket.sendCommand({
        type: "library",
        command: "update anime list",
        data: { newUsername: username, listType: listProviders[type].commandType }
    });
}

// Turn off only the sources selected by this preset, preserving independent lists
function deactivateList(list) {
    if (list.type !== "amq") removeProviderList(list.type, true);
    if (list.customMode > 0) clearCustomSelection();
    else refreshListSelection();
}

// Keep a snapshot of the requested list until its result or timeout arrives
function loadList(list) {
    if (pendingListLoad) return;
    if (list.customMode > 0 && !findCustom(list.customListId)?.onlyAnime) {
        messageDisplayer.displayMessage("This AMQ list is unavailable. Edit the saved preset first.");
        return;
    }
    if (list.type === "amq") {
        applyCustom(list.customListId, 1);
        return;
    }
    if (!list.username.trim()) return;
    const request = { list: { ...list }, timeoutId: null };
    pendingListLoad = request;
    request.timeoutId = setTimeout(() => {
        if (pendingListLoad !== request) return;
        clearPendingListLoad();
        messageDisplayer.displayMessage("List Update Timed Out");
    }, listLoadTimeoutMs);
    refreshLoadingIndicators();
    sendListUpdate(list.type, list.username);
}

// Release the active request and return its saved list snapshot
function clearPendingListLoad() {
    if (!pendingListLoad) return null;
    const request = pendingListLoad;
    clearTimeout(request.timeoutId);
    pendingListLoad = null;
    refreshLoadingIndicators();
    return request.list;
}

// Keep loading feedback attached to matching rows after table rebuilds
function refreshLoadingIndicators() {
    const pending = pendingListLoad?.list;
    $listBody.children(".qllRow").each(function () {
        const list = $(this).data("list");
        const loading = pending && providerMatches(list, pending) &&
            pending.customMode === list.customMode && pending.customListId === list.customListId;
        $(this).find(".qllLoadingSpinner").toggleClass("hidden", !loading);
        $(this).find(".qllLoadIcon").toggleClass("hidden", !!loading);
        $(this).find(".qllLoadListButton").prop("disabled", !!pending);
    });
}

// Apply statuses and remove other lists only after a successful load
function handleListUpdateResult(result) {
    queueMicrotask(refreshListSelection);
    // Removal replies share this event and must not finish a later load
    if (result.message === "setting_window.anime_list.update_messages.list_removed") return;
    const list = clearPendingListLoad();
    if (!list) return;
    if (!result.success) {
        messageDisplayer.displayMessage("Update Unsuccessful", localizationHandler.translate(result.message));
        return;
    }
    listProviders[list.type].$username.val(list.username);
    applyListStatuses(list);
    if (list.customMode !== -1 && !applyCustom(list.customListId, list.customMode)) {
        messageDisplayer.displayMessage("Provider loaded, but the AMQ list is no longer available.");
    }
    for (const type of Object.keys(listProviders)) {
        if (type !== list.type) removeProviderList(type);
    }
}

// Regular loads only replace providers that AMQ has already imported
function removeProviderList(type, force = false) {
    const provider = listProviders[type];
    if (!force && !provider.$lastUpdate.text()) return;
    provider.$username.val("");
    sendListUpdate(type, "");
}

// Clear all active lists from any of the existing clear controls
function clearCurrentLists() {
    const pending = clearPendingListLoad();
    for (const [type, provider] of Object.entries(listProviders)) {
        // An import may still be waiting for its first update date
        removeProviderList(type, pending?.type === type || !!provider.$username.val().trim());
    }
    clearCustomSelection();
    messageDisplayer.displayMessage("All current lists cleared");
}

// Preserve the existing provider priority for automatic login refreshes
function updateCurrentList() {
    for (const [type, provider] of Object.entries(listProviders)) {
        const username = provider.$username.val();
        if (!username) continue;
        sendListUpdate(type, username);
        return;
    }
}

// Send status changes only when their native checkboxes need updating
function applyListStatuses(list) {
    for (const [key, status] of Object.entries(listStatuses)) {
        const enabled = list[key];
        if (status.$checkbox.prop("checked") === enabled) continue;
        status.$checkbox.prop("checked", enabled);
        socket.sendCommand({
            type: "settings",
            command: "update use list entry " + status.command,
            data: { on: enabled }
        });
    }
}

// Ask how an import should affect the existing lists and preferences
async function askImportMode() {
    const result = await Swal.fire({
        title: "Select Import Method",
        input: "select",
        inputOptions: {
            append: "Append to current lists",
            replace: "Replace all lists",
            restore: "Replace lists & settings"
        },
        inputPlaceholder: " ",
        showCancelButton: true,
        cancelButtonText: "Cancel",
        allowOutsideClick: true
    });
    return result.value;
}

// Reject malformed imports before any current lists or preferences are changed
function validateImport(value) {
    if (!value || typeof value !== "object" || Array.isArray(value) || !Array.isArray(value.savedLists)) {
        throw new Error("Expected an object containing savedLists.");
    }
    const imported = normalizeSettings(value);
    if (imported.savedLists.length !== value.savedLists.length || imported.savedLists.some(list => list.type !== "amq" && !list.username.trim())) {
        throw new Error("Check the provider names, usernames and AMQ list presets.");
    }
    return imported;
}

// Save the selected import before changing live lists, preferences, or hotkeys
async function importSettings(fileInput) {
    const file = fileInput.files[0];
    fileInput.value = "";
    if (!file) return;

    fileInput.disabled = true;
    let imported;
    let mode;
    let settings;
    try {
        imported = validateImport(JSON.parse(await file.text()));
        mode = await askImportMode();
        if (!mode) return;
        settings = prepareListImport(imported, mode);
        saveSettings(settings);
    }
    catch (error) {
        console.error("Quick Load Lists: import failed", error);
        messageDisplayer.displayMessage("Upload Error", error.message);
        return;
    }
    finally {
        fileInput.disabled = false;
    }

    savedLists = settings.savedLists;
    if (mode === "restore") {
        autoUpdateOnLogin = settings.autoUpdateOnLogin;
        hotkeyController.setBindings(settings.hotKeys);
        updateSettingsControls();
    }
    renderSavedLists();
    renderEditTable();
    const count = imported.savedLists.length;
    messageDisplayer.displayMessage("Imported " + count + " list" + (count === 1 ? "" : "s"));
}

// Assemble the final settings using the lists and preferences at confirmation time
function prepareListImport(imported, mode) {
    const settings = getSettingsData();
    settings.savedLists = mode === "append"
        ? settings.savedLists.concat(imported.savedLists)
        : imported.savedLists;
    if (mode === "restore") {
        settings.hotKeys = hotkeyController.normalizeImportedBindings(imported.hotKeys);
        settings.autoUpdateOnLogin = imported.autoUpdateOnLogin;
    }
    return settings;
}

// Download the same settings payload used for local storage
function exportSettings() {
    if (!savedLists.length) {
        messageDisplayer.displayMessage("Nothing to export");
        return;
    }
    downloadJson(getSettingsData(), "amq quick load lists backup.json", 2);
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

// Load preferences using the same normalization as file imports
function loadSettings() {
    return normalizeSettings(readStorageObject(storageKey));
}

// Repair saved fields without changing any runtime globals
function normalizeSettings(value) {
    const settings = {
        autoUpdateOnLogin: false,
        savedLists: []
    };
    if (typeof value.autoUpdateOnLogin === "boolean") settings.autoUpdateOnLogin = value.autoUpdateOnLogin;
    if (Array.isArray(value.savedLists)) {
        for (const entry of value.savedLists) {
            const list = normalizeSavedList(entry);
            if (list) settings.savedLists.push(list);
        }
    }
    settings.hotKeys = value.hotKeys;
    return settings;
}

// Keep provider fields and the optional custom list reference in each preset
function normalizeSavedList(value) {
    if (!value || typeof value.type !== "string") return null;
    const standalone = value.type === "amq";
    if (!standalone && (!Object.hasOwn(listProviders, value.type) || typeof value.username !== "string")) return null;
    const customMode = standalone ? 1 : value.customMode ?? -1;
    if (!Number.isInteger(customMode) || customMode < -1 || customMode > 3) return null;
    const customListId = customMode > 0 ? value.customListId : null;
    if (customMode > 0 && !Number.isInteger(customListId) &&
        !(typeof customListId === "string" && customListId.trim())) return null;
    const list = {
        username: standalone ? "" : value.username,
        type: value.type,
        comment: typeof value.comment === "string" ? value.comment : "",
        customMode,
        customListId
    };
    for (const key of Object.keys(listStatuses)) {
        list[key] = value[key] === true;
    }
    return list;
}

// Collect the individual persisted globals for storage and exports
function getSettingsData() {
    return { savedLists, hotKeys: hotkeyController.bindings, autoUpdateOnLogin };
}

// Save the current settings or a prepared backup before applying it
function saveSettings(settings = getSettingsData()) {
    localStorage.setItem(storageKey, JSON.stringify(settings));
}

// Match the CSLG modal spacing, panel colors and six-dot row grips
function applyStyles() {
    const style = document.createElement("style");
    style.id = "quickLoadListsStyle";
    style.textContent = /*css*/`
        #qllSettingsModal {
            --qllHeader: var(--primaryColor, #1b1b1b);
            --qllPanel: color-mix(in srgb, var(--primaryColor, #1b1b1b), var(--secondaryColor, #424242));
            --qllAccent: var(--accentColor, #4497ea);
            --qllHighlight: var(--accentColorContrast, #80c7ff);
            --qllDivider: 1px solid color-mix(in srgb, currentColor 10%, transparent);
            color: var(--textColor, #e6e6e6);
        }
        #qllSettingsModal .modal-dialog {
            width: 800px;
            max-width: calc(100% - 20px);
            margin-left: auto;
            margin-right: auto;
        }
        #qllSettingsModal .modal-content {
            display: flex;
            flex-direction: column;
            max-height: calc(100dvh - 60px);
        }
        #qllSettingsModal .modal-header, #qllTabContainer {
            flex: none;
        }
        #qllSettingsModal .close {
            margin-right: 11px;
        }
        #qllTabContainer > .tab > h5 {
            margin: 5px;
        }
        #qllInfoTab {
            width: 45px;
        }
        @media (max-width: 680px) {
            #qllTabContainer {
                display: flex;
                flex-wrap: wrap;
                min-width: 0;
                height: auto;
            }
            #qllTabContainer > .tab {
                height: 27px;
            }
            #qllInfoTab {
                margin-left: auto;
            }
        }
        .qllInfoIdentity, .qllInfoLinks {
            display: flex;
            align-items: center;
        }
        .qllInfoIdentity {
            flex-wrap: wrap;
            gap: 12px;
            padding: 14px;
        }
        .qllInfoIdentity > i {
            padding: 10px;
            border-radius: 4px;
            background: color-mix(in srgb, var(--accentColor, #337ab7) 32%, transparent);
            color: var(--qllHighlight);
            font-size: 22px;
        }
        .qllInfoTitle {
            font-size: 18px;
            font-weight: normal;
        }
        .qllInfoMeta {
            font-size: 12px;
            color: color-mix(in srgb, currentColor 82%, transparent);
        }
        .qllInfoLinks {
            margin-left: auto;
            gap: 14px;
        }
        #qllSettingsModal .modal-body {
            padding: 12px;
            min-height: 0;
            overflow-y: auto;
            scrollbar-width: thin;
        }
        #qllSettingsModal .modal-footer {
            display: flex;
            flex: none;
            align-items: center;
            gap: 10px;
            padding: 12px;
        }
        #qllSettingsModal .modal-footer::before,
        #qllSettingsModal .modal-footer::after {
            display: none;
        }
        #qllCurrent {
            flex: 1;
            text-align: left;
            overflow-wrap: anywhere;
        }
        #qllSettingsModal .tabSection,
        .qllSettingsColumns {
            display: grid;
            grid-auto-columns: minmax(0, 1fr);
            gap: 12px;
        }
        .qllSettingsColumns {
            grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
            align-items: start;
        }
        .qllSettingsPanel {
            background: var(--qllPanel);
            border-radius: 4px;
            overflow: hidden;
            min-width: 0;
        }
        .qllSettingsPanel > h4,
        .qllLine,
        .qllActions {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 10px;
            padding: 9px 10px;
            margin: 0;
        }
        .qllSettingsPanel > h4 {
            gap: 8px;
            background: var(--qllHeader);
            font-size: 14px;
            font-weight: bold;
        }
        #qllSettingsModal .qllRight {
            margin-left: auto;
        }
        .qllActions {
            padding: 0;
            justify-content: flex-end;
        }
        #qllSettingsModal label {
            font-weight: normal;
            margin: 0;
        }
        #qllSettingsModal input[type=checkbox] {
            margin: 0;
            width: 14px;
            height: 14px;
            accent-color: var(--qllAccent);
        }
        #qllSettingsModal :is(input[type=text], select, .hk-input) {
            min-width: 0;
            height: 31px;
            padding: 5px 8px;
            color: inherit;
            background: var(--qllHeader);
            border: 0;
            border-radius: 3px;
        }
        #qllSettingsModal :is(.qllFlat, .hk-clear) {
            color: inherit;
            font: inherit;
            background: transparent;
            border: none;
            padding: 0;
            min-width: 20px;
            cursor: pointer;
        }
        #qllSettingsModal h4 .qllFlat {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 6px;
            padding: 2px 4px;
            font-size: 13px;
            font-weight: normal;
        }
        #qllSettingsModal .qllFlat:where(:enabled):is(:hover, :focus-visible) {
            color: var(--qllHighlight);
        }
        #qllSettingsModal :is(.qllTrash, .hk-clear):hover {
            color: #e45454;
        }
        #qllSettingsModal .qllFlat:disabled {
            cursor: default;
            opacity: .65;
        }
        #qllSettingsModal [hidden] {
            display: none;
        }
        .qllTablePanel {
            overflow-x: auto;
        }
        #qllTable,
        #qllHotkeyTable {
            width: 100%;
        }
        #qllTable th {
            background: var(--qllHeader);
        }
        #qllTable :is(th, td),
        #qllHotkeyTable td {
            padding: 8px 10px;
            vertical-align: middle;
        }
        #qllTable td {
            max-width: 190px;
            overflow-wrap: anywhere;
        }
        #qllTable :is(th, td):last-child {
            width: 38px;
            text-align: center;
        }
        #qllTable .qllLoadListButton {
            text-align: left;
            font-weight: bold;
            max-width: 100%;
            overflow-wrap: anywhere;
        }
        #qllTable .qllPresetLabel {
            font-size: 13px;
        }
        .qllWarning {
            color: #ec985b;
        }
        .qllEmpty {
            text-align: center;
            padding: 16px;
        }
        .qllRow + .qllRow,
        .qllEditRow + .qllEditRow,
        #qllEntries > div + div,
        #qllHotkeyTable tr + tr {
            border-top: var(--qllDivider);
        }
        .qllRow.selected {
            box-shadow: inset 3px 0 var(--qllAccent);
            background: color-mix(in srgb, var(--qllAccent) 23%, transparent);
        }
        .qllFlags,
        .qllStatusButtons {
            display: flex;
        }
        .qllStatusButtons {
            gap: 4px;
        }
        .qllFlags span {
            width: 16px;
            text-align: center;
            opacity: .38;
            font-size: 13px;
        }
        .qllFlags .included {
            opacity: 1;
            font-weight: bold;
        }
        .qllStatusButtons button {
            width: 27px;
            height: 29px;
            padding: 0;
            background: var(--qllHeader);
            color: inherit;
            opacity: .6;
            border: none;
            border-radius: 3px;
        }
        .qllStatusButtons button[data-enabled=true] {
            background: var(--qllAccent);
            font-weight: bold;
            opacity: 1;
        }
        .qllStatusButtons button:enabled:hover {
            filter: brightness(1.2);
        }
        .qllEditRow {
            display: grid;
            grid-template-columns: 20px minmax(0, 1fr) 20px;
            align-items: center;
            column-gap: 8px;
            padding: 9px;
        }
        .qllDraftFields {
            display: grid;
            grid-template-columns: minmax(0, 1fr) 130px auto minmax(0, 1.15fr) auto;
            gap: 8px;
            align-items: center;
        }
        .qllStandalone .qllDraftFields {
            grid-template-columns: minmax(0, 1.4fr) 130px minmax(0, 1fr);
        }
        .qllStandalone :is(.username, .qllStatusButtons, .qllPresetToggle) {
            display: none;
        }
        #qllSettingsModal .qllPresetToggle {
            font-size: 15px;
            width: 24px;
            height: 31px;
        }
        .qllPresetFields,
        .qllPresetFields label {
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 8px;
            min-width: 0;
        }
        .qllPresetFields {
            grid-column: 2;
            padding-top: 8px;
            font-size: 13px;
        }
        .qllPresetList {
            flex: 1;
        }
        #qllSettingsModal .qllGrip {
            display: flex;
            align-items: center;
            justify-content: center;
            height: 30px;
            cursor: grab;
            touch-action: none;
        }
        .qllGrip::before {
            content: "";
            flex: 0 0 12px;
            height: 18px;
            background: radial-gradient(circle, currentColor 1.5px, transparent 1.8px) 0 0 / 6px 6px;
            opacity: .8;
        }
        .qllGrip:focus-visible {
            outline: 2px solid var(--qllHighlight);
        }
        .qllDragging {
            opacity: .55;
        }
        #qllActiveCustom {
            flex: 1 1 205px;
        }
        #qllModes {
            flex: 1.5 1 335px;
            flex-wrap: wrap;
        }
        .qllModeButtons {
            display: flex;
            border-radius: 3px;
            overflow: hidden;
        }
        .qllModeButtons button {
            flex: 1 1 auto;
            border: 0;
            background: var(--qllHeader);
            color: inherit;
            padding: 6px 10px;
        }
        .qllModeButtons button + button {
            border-left: var(--qllDivider);
        }
        .qllModeButtons button:enabled:not(.selected):hover {
            background: var(--secondaryColor, #424242);
        }
        .qllModeButtons button.selected {
            background: var(--qllAccent);
        }
        #qllModes button:disabled {
            opacity: .5;
        }
        #qllCustomBrowser {
            display: grid;
            grid-template-columns: 37% minmax(0, 1fr);
            height: clamp(285px, 100dvh - 285px, 420px);
        }
        #qllCustomLists,
        #qllEntries {
            min-height: 0;
            overflow-y: auto;
            scrollbar-width: thin;
            overscroll-behavior: contain;
        }
        #qllCustomLists {
            position: relative;
            background: color-mix(in srgb, var(--qllHeader) 43%, var(--qllPanel));
            border-right: var(--qllDivider);
        }
        #qllSettingsModal .qllCustomList {
            display: flex;
            align-items: center;
            gap: 10px;
            width: 100%;
            min-height: 54px;
            padding: 8px 12px;
            border-bottom: var(--qllDivider);
            text-align: left;
            overflow-wrap: anywhere;
        }
        #qllSettingsModal .qllCustomList:hover {
            background: color-mix(in srgb, currentColor 6%, transparent);
        }
        #qllSettingsModal .qllCustomList.selected {
            background: var(--qllPanel);
            box-shadow: inset 3px 0 var(--qllAccent);
        }
        .qllCustomList strong {
            font-weight: normal;
        }
        .qllCustomList .fa-check {
            color: var(--qllHighlight);
            margin-left: auto;
        }
        #qllCustomBrowser small {
            display: block;
            font-size: 12px;
        }
        #qllCustomBrowser small,
        #qllPreviewCount,
        .qllCustomList .fa-fw,
        #qllEntries i {
            color: color-mix(in srgb, currentColor 78%, transparent);
        }
        #qllCustomPreview {
            display: flex;
            flex-direction: column;
            min-height: 0;
            padding: 12px 15px;
            font-size: 13px;
        }
        .qllPreviewTitle,
        .qllPreviewActions,
        #qllPreviewModes,
        #qllPreviewCount {
            flex: none;
        }
        .qllPreviewTitle {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
        }
        #qllPreviewName {
            margin: 0;
            font-size: 18px;
            line-height: 1.3;
            font-weight: normal;
            overflow-wrap: anywhere;
        }
        #qllPreviewModes {
            margin-top: 10px;
        }
        #qllPreviewModes button {
            flex: 1;
            padding: 6px 3px;
        }
        #qllPreviewModes button:not(.selected) i {
            display: none;
        }
        #qllPreviewModes button.selected i {
            margin-right: 5px;
        }
        #qllEntries {
            flex: 1;
            margin: 10px 0;
        }
        #qllEntries > div {
            display: flex;
            align-items: baseline;
            gap: 8px;
            padding: 4px 0;
            overflow-wrap: anywhere;
        }
        #qllEntries i {
            flex: 0 0 15px;
            font-size: 12px;
            text-align: center;
        }
        .qllPreviewActions {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 4px 15px;
            border-top: var(--qllDivider);
            padding-top: 7px;
        }
        #qllSettingsModal .qllPreviewActions button {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            min-height: 30px;
        }
        @media (max-width: 600px) {
            #qllCustomBrowser {
                grid-template-columns: minmax(0, 1fr);
                height: auto;
            }
            #qllCustomLists {
                display: grid;
                grid-template-columns: repeat(2, minmax(0, 1fr));
                max-height: 170px;
                border-right: 0;
            }
            #qllSettingsModal .qllCustomList {
                gap: 6px;
                padding: 7px 9px;
            }
            .qllCustomList .fa-fw {
                display: none;
            }
            #qllCustomPreview {
                height: clamp(310px, 100dvh - 440px, 420px);
                padding: 10px;
            }
            .qllPreviewActions {
                font-size: 12px;
                column-gap: 9px;
            }
        }
        #qllHotkeyTable td:last-child {
            display: flex;
            flex-direction: row-reverse;
            align-items: center;
            gap: 6px;
        }
        #qllHotkeyTable .hk-input {
            width: 165px;
            white-space: nowrap;
        }
        #qllHotkeyTable .recording {
            outline: 2px solid var(--qllAccent);
        }
        #qllOpenButton {
            display: flex;
            align-items: center;
            gap: 8px;
            margin: 8px 0 0 auto;
            padding: 0;
            border: 0;
            background: transparent;
            color: inherit;
            font-size: 16px;
            font-weight: bold;
            cursor: pointer;
        }
        #qllOpenButton:is(:hover, :focus-visible) {
            color: var(--accentColorContrast, #80c7ff);
        }
        @media (max-width: 360px) {
            .qllInfoTitle {
                font-size: 16px;
            }
        }
        @media (max-width: 700px) {
            .qllSettingsColumns {
                grid-template-columns: minmax(0, 1fr);
            }
            .qllDraftFields,
            .qllStandalone .qllDraftFields {
                grid-template-columns: minmax(0, 1fr) minmax(125px, 1fr);
            }
            .qllStatusButtons {
                grid-row: 3;
            }
            .qllPresetToggle {
                justify-self: end;
            }
            .qllDraftFields .comment {
                grid-column: 1 / -1;
            }
            .qllPresetList {
                flex-basis: 100%;
            }
        }
    `;
    document.head.appendChild(style);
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

startScript();
