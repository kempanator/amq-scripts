// ==UserScript==
// @name         AMQ Quick Load Lists
// @namespace    https://github.com/kempanator
// @version      0.31
// @description  Adds a window for saving and quick loading anime lists
// @author       kempanator
// @match        https://*.animemusicquiz.com/*
// @grant        none
// @require      https://github.com/joske2865/AMQ-Scripts/raw/master/common/amqScriptInfo.js
// @require      https://github.com/joske2865/AMQ-Scripts/raw/master/common/amqWindows.js
// @downloadURL  https://github.com/kempanator/amq-scripts/raw/main/amqQuickLoadLists.user.js
// @updateURL    https://github.com/kempanator/amq-scripts/raw/main/amqQuickLoadLists.user.js
// ==/UserScript==

/*
How to open the window:
    bottom right gear icon > click "Load Lists"
*/

"use strict";
if (typeof Listener === "undefined") return;

let quickLoadListsWindow;
let savedLists;
let selectedColor;
let autoUpdateOnLogin;  //current list in game settings, not this script
let hotkeyController;
let pendingListLoad = null;
let $listBody;
let $editTable;

const storageKey = "quickLoadLists";
const listLoadTimeoutMs = 30000;
const listProviders = {
    anilist: {
        shortName: "ANI",
        commandType: "ANILIST",
        profileUrl: "https://anilist.co/user/",
        usernameSelector: "#aniListUserNameInput",
        lastUpdateSelector: "#aniListLastUpdateDate",
        updateEvent: "aniListLastUpdate update"
    },
    myanimelist: {
        shortName: "MAL",
        commandType: "MAL",
        profileUrl: "https://myanimelist.net/profile/",
        usernameSelector: "#malUserNameInput",
        lastUpdateSelector: "#malLastUpdateDate",
        updateEvent: "malLastUpdate update"
    },
    kitsu: {
        shortName: "KIT",
        commandType: "KITSU",
        profileUrl: "https://kitsu.io/users/",
        usernameSelector: "#kitsuUserNameInput",
        lastUpdateSelector: "#kitsuLastUpdated",
        updateEvent: "kitsuLastUpdate update"
    },
    animeoshi: {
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
        label: "Open This Window",
        defaultBinding: { key: "Q", ctrl: false, alt: true, shift: false },
        run: toggleWindow
    },
    animeListModal: {
        label: "Open Anime List Modal",
        run: openAnimeListSettings
    },
    removeList: {
        label: "Remove List",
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
    selectedColor = settings.selectedColor;
    autoUpdateOnLogin = settings.autoUpdateOnLogin;
    hotkeyController = new HotkeyController({
        actions: hotkeyActions,
        savedBindings: settings.hotKeys,
        onChange: saveSettings
    });
}

// Setup
function setup() {
    cacheGameControls();
    createWindow();
    createGameSettingsControls();
    bindWindowControls();
    bindGameListeners();
    bindAnimeListInputs();
    hotkeyController.renderTable(document.querySelector("#qllHotkeyTable tbody"));
    hotkeyController.start();
    updateSettingsControls();
    renderSavedLists();
    renderEditTable();
    switchTab("qllUse");
    applyStyles();
    applySelectedColor();
    if (autoUpdateOnLogin) updateCurrentList();
    registerScriptInfo();
}

// Cache native controls only after AMQ has initialized them
function cacheGameControls() {
    for (const provider of Object.values(listProviders)) {
        provider.$username = $(provider.usernameSelector);
        provider.$lastUpdate = $(provider.lastUpdateSelector);
    }
    for (const status of Object.values(listStatuses)) {
        status.$checkbox = $(status.selector);
    }
}

// Create the window layout separately from its handlers
function createWindow() {
    quickLoadListsWindow = new AMQWindow({
        id: "quickLoadListsWindow",
        title: "Quick Load Lists",
        width: 740,
        height: 350,
        minWidth: 0,
        minHeight: 0,
        zIndex: 1010,
        resizable: true,
        draggable: true
    });
    quickLoadListsWindow.addPanel({
        id: "quickLoadListsPanel",
        width: 1.0,
        height: "100%",
        scrollable: { x: false, y: true }
    });
    quickLoadListsWindow.window.find(".modal-header").html(/*html*/`
        <div class="qllHeaderRow">
            <h2>Quick Load Lists</h2>
            <div class="qllHeaderActions">
                <button type="button" class="qllHeaderButton qllClearButton" data-action="clear"
                    data-content="Clear current list">
                    <i class="fa fa-trash" aria-hidden="true"></i>
                </button>
                <button type="button" class="qllHeaderButton" data-action="open-settings"
                    data-content="Show anime list settings">
                    <i class="fa fa-list-alt" aria-hidden="true"></i>
                </button>
                <button type="button" class="qllHeaderButton qllCloseButton" data-action="close">
                    <i class="fa fa-times" aria-hidden="true"></i>
                </button>
            </div>
        </div>
        <nav id="qllTabContainer" class="tabContainer">
            <button type="button" id="qllUseTab" class="tab clickAble" data-tab="qllUse"><span>Use</span></button>
            <button type="button" id="qllEditTab" class="tab clickAble" data-tab="qllEdit"><span>Edit</span></button>
            <button type="button" id="qllSettingsTab" class="tab clickAble" data-tab="qllSettings"><span>Settings</span></button>
        </nav>
    `);
    quickLoadListsWindow.panels[0].panel.append(/*html*/`
        <div id="qllUseContainer" class="tabSection" data-tab="qllUse">
            <table id="qllTable">
                <thead>
                    <tr>
                        <th scope="col" class="username">Username</th>
                        <th scope="col" class="type">List</th>
                        <th scope="col" class="status">Status</th>
                        <th scope="col" class="comment">Comment</th>
                    </tr>
                </thead>
                <tbody></tbody>
            </table>
        </div>
        <div id="qllEditContainer" class="tabSection" data-tab="qllEdit">
            <div class="qllEditorToolbar">
                <button type="button" class="btn btn-success" data-action="save-lists">Save</button>
                <button type="button" class="btn btn-default" data-action="add-list">
                    <i class="fa fa-plus" aria-hidden="true"></i>
                </button>
            </div>
            <div id="qllEditTable"></div>
        </div>
        <div id="qllSettingsContainer" class="tabSection" data-tab="qllSettings">
            <table id="qllHotkeyTable">
                <thead><tr><th scope="col">Action</th><th scope="col">Keybind</th></tr></thead>
                <tbody></tbody>
            </table>
            <div class="qllSettingsRow">
                <label class="qllCheckboxLabel">
                    <input id="qllAutoUpdateOnLogin" type="checkbox">
                    Auto update current list on log in
                </label>
            </div>
            <div class="qllSettingsRow">
                <label for="qllSelectedColor">Selected Color:</label>
                <input id="qllSelectedColor" type="color">
            </div>
            <div class="qllSettingsRow">
                <button type="button" class="btn btn-default" data-action="import">Import</button>
                <button type="button" class="btn btn-default" data-action="export">Export</button>
                <input id="qllImportFile" type="file" accept=".json" hidden>
            </div>
        </div>
    `);
    $listBody = quickLoadListsWindow.window.find("#qllTable tbody");
    $editTable = quickLoadListsWindow.window.find("#qllEditTable");
    addHoverHelp(quickLoadListsWindow.window.find(".qllHeaderButton[data-content]"));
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
        // Use Bootstrap's hover exit to cancel any delayed show as well.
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

// Dismiss active hints before their container is hidden
function hideHoverHelp($container) {
    $container.find("[data-amq-hover-help-active]").each(function () {
        $(this).triggerHandler("mouseleave.popover");
    });
}

// Add the existing open and clear actions to AMQ's list settings
function createGameSettingsControls() {
    const $controls = $(/*html*/`
        <div id="qllGameSettingsControls">
            <div class="qllGameSettingsTitle">Quick Load Lists Script</div>
            <div class="qllGameSettingsActions">
                <button type="button" class="btn btn-primary" data-action="open">Open</button>
                <button type="button" class="btn btn-danger" data-action="clear">Clear</button>
            </div>
        </div>
    `);
    $controls.on("click", "button[data-action]", event => {
        switch (event.currentTarget.dataset.action) {
            case "open":
                quickLoadListsWindow.open();
                break;
            case "clear":
                clearCurrentLists();
                break;
        }
    });
    $("#settingsAnimeListContainer > div > .row > .col-xs-6:eq(1)").append($controls);
    $("#optionListSettings").before(
        $("<li>", { class: "clickAble", text: "Load Lists" })
            .on("click", () => quickLoadListsWindow.open())
    );
}

// Bind window actions once, including dynamically created list rows
function bindWindowControls() {
    const $root = quickLoadListsWindow.window;
    $("#qllTabContainer").on("click", ".tab[data-tab]", event => {
        switchTab(event.currentTarget.dataset.tab);
    });
    $root.on("click", "button[data-action]", event => {
        switch (event.currentTarget.dataset.action) {
            case "close":
                closeWindow();
                break;
            case "open-settings":
                openAnimeListSettings();
                break;
            case "clear":
                clearCurrentLists();
                break;
            case "save-lists":
                saveEditedLists();
                break;
            case "add-list":
                $editTable.append(createEditRow(createEmptyList()));
                break;
            case "import":
                $("#qllImportFile").trigger("click");
                break;
            case "export":
                exportSettings();
                break;
        }
    });
    $listBody.on("click", ".qllLoadListButton", event => {
        const list = $(event.currentTarget).closest(".qllRow").data("list");
        loadList(list);
    });
    $editTable.on("click", "button[data-edit-action]", handleEditRowAction);
    bindEditRowDragEvents();
    $("#qllAutoUpdateOnLogin").on("change", function () {
        autoUpdateOnLogin = this.checked;
        saveSettings();
    });
    $("#qllSelectedColor").on("change", function () {
        selectedColor = this.value;
        applySelectedColor();
        saveSettings();
    });
    $("#qllImportFile").on("change", function () {
        importSettings(this);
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

// Open or close the window without changing its selected tab
function toggleWindow() {
    quickLoadListsWindow.isVisible() ? closeWindow() : quickLoadListsWindow.open();
}

// Dismiss header hints when closing the window with a button or shortcut
function closeWindow() {
    hideHoverHelp(quickLoadListsWindow.window);
    quickLoadListsWindow.close();
}

// Open the native list settings from either the header or a shortcut
function openAnimeListSettings() {
    $("#settingModal").modal("show");
    options.selectTab("settingsAnimeListContainer", $("#smAnimeListTab"));
}

// Select a tab and show its matching section
function switchTab(tabKey) {
    const $tabRoot = $("#quickLoadListsWindow");
    $tabRoot.find(".tab").removeClass("selected");
    $tabRoot.find(".tabSection").hide();
    $tabRoot.find(`.tab[data-tab="${tabKey}"]`).addClass("selected");
    $tabRoot.find(`.tabSection[data-tab="${tabKey}"]`).show();
}

// Reflect loaded or imported preferences in their controls
function updateSettingsControls() {
    $("#qllSelectedColor").val(selectedColor);
    $("#qllAutoUpdateOnLogin").prop("checked", autoUpdateOnLogin);
}

// Change the highlight without rebuilding the stylesheet
function applySelectedColor() {
    quickLoadListsWindow.window[0].style.setProperty("--qll-selected-color", selectedColor);
}

// Register script information for the installed userscripts menu
function registerScriptInfo() {
    AMQ_addScriptData({
        name: "Quick Load Lists",
        author: "kempanator",
        version: GM_info.script.version,
        link: "https://github.com/kempanator/amq-scripts/raw/main/amqQuickLoadLists.user.js",
        description: `
            <p>Adds a window for saving and quick loading anime lists</p>
            <p>To open the window: bottom right gear icon > click "Load Lists"</p>
        `
    });
}

// Render saved entries without discarding a request that is still in flight
function renderSavedLists() {
    const rows = savedLists.map(createSavedListRow);
    $listBody.empty().append(rows);
    refreshLoadingIndicators();
    refreshListSelection();
}

// Create a saved-list row using text setters for all user-provided values
function createSavedListRow(list) {
    const provider = listProviders[list.type];
    const $row = $("<tr>", { class: "qllRow" }).data("list", list);
    const $loadButton = $("<button>", {
        type: "button",
        class: "qllLoadListButton",
        text: list.username
    });
    const $profileLink = $("<a>", {
        href: provider.profileUrl + encodeURIComponent(list.username),
        target: "_blank",
        rel: "noopener noreferrer",
        text: provider.shortName
    });
    const $statuses = $("<td>", { class: "status" });
    for (const [key, status] of Object.entries(listStatuses)) {
        $statuses.append(
            $("<span>", { text: status.label, title: status.title })
                .toggleClass("disabled", !list[key])
        );
    }
    $row.append(
        $("<td>", { class: "username" }).append($loadButton),
        $("<td>", { class: "type" }).append($profileLink),
        $statuses,
        $("<td>", { class: "comment" }).append(
            document.createTextNode(list.comment),
            $("<i>", { "aria-hidden": "true", class: "fa fa-spinner fa-spin qllLoadingSpinner hidden" })
        )
    );
    return $row;
}

// Rebuild editable rows after startup or an import
function renderEditTable() {
    $editTable.empty();
    for (const list of savedLists) {
        $editTable.append(createEditRow(list));
    }
}

// Give a new draft the same included statuses as the original editor
function createEmptyList() {
    const list = { username: "", type: "anilist", comment: "" };
    for (const key of Object.keys(listStatuses)) {
        list[key] = true;
    }
    return list;
}

// Build one editor row from a single list object
function createEditRow(list) {
    const $row = $(/*html*/`
        <div class="qllEditRow">
            <span class="qllDragHandle" draggable="true" title="Drag to reorder">
                <i class="fa fa-bars" aria-hidden="true"></i>
            </span>
            <input class="form-control username" type="text" placeholder="username">
            <select class="form-control type"></select>
            <div class="qllStatusButtons"></div>
            <input class="form-control comment" type="text" placeholder="comment">
            <button type="button" class="btn btn-danger delete" data-edit-action="delete">
                <i class="fa fa-minus" aria-hidden="true"></i>
            </button>
        </div>
    `);
    $row.find(".username").val(list.username);
    const $type = $row.find(".type");
    for (const type of Object.keys(listProviders)) {
        $type.append($("<option>", { value: type, text: type }));
    }
    $type.val(list.type);
    $row.find(".comment").val(list.comment);
    const $statuses = $row.find(".qllStatusButtons");
    for (const [key, status] of Object.entries(listStatuses)) {
        $statuses.append($("<button>", {
            "type": "button",
            "class": "btn btn-default status " + key,
            "data-edit-action": "status",
            "data-status": key,
            "data-enabled": String(list[key]),
            "title": status.title,
            "text": status.label
        }));
    }
    return $row;
}

// Reorder drafts with a drag handle while leaving form controls interactive
function bindEditRowDragEvents() {
    let drag = null;
    $editTable.on("dragstart", ".qllDragHandle", event => {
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
    $editTable.on("dragend", ".qllDragHandle", () => {
        if (!drag.dropped) {
            $editTable[0].insertBefore(drag.row, drag.nextSibling);
        }
        drag.row.classList.remove("qllDragging");
        drag = null;
    });
}

// Handle draft deletion and status changes without rebuilding the editor
function handleEditRowAction(event) {
    const button = event.currentTarget;
    const $row = $(button).closest(".qllEditRow");
    switch (button.dataset.editAction) {
        case "delete":
            $row.remove();
            break;
        case "status":
            button.dataset.enabled = String(button.dataset.enabled !== "true");
            break;
    }
}

// Commit drafts while leaving the editable rows in their current order
function saveEditedLists() {
    savedLists = $editTable.children(".qllEditRow").toArray().map(row => {
        const $row = $(row);
        const list = {
            username: $row.find(".username").val(),
            type: $row.find(".type").val(),
            comment: $row.find(".comment").val()
        };
        for (const key of Object.keys(listStatuses)) {
            list[key] = $row.find("[data-status=" + key + "]").attr("data-enabled") === "true";
        }
        return list;
    });
    renderSavedLists();
    saveSettings();
}

// Compare list identities and flags independently of their display comments
function listsMatch(first, second) {
    if (first.type !== second.type) return false;
    if (first.username.trim().toLowerCase() !== second.username.trim().toLowerCase()) return false;
    return Object.keys(listStatuses).every(key => first[key] === second[key]);
}

// Highlight every saved entry matching the current game settings
function refreshListSelection() {
    const statuses = {};
    for (const [key, status] of Object.entries(listStatuses)) {
        statuses[key] = status.$checkbox.prop("checked");
    }
    $listBody.children(".qllRow").each(function () {
        const list = $(this).data("list");
        const currentList = {
            ...statuses,
            type: list.type,
            username: listProviders[list.type].$username.val()
        };
        $(this).toggleClass("selected", listsMatch(list, currentList));
    });
}

// Send the same update command for loading, refreshing, or removing a provider list
function sendListUpdate(type, username) {
    socket.sendCommand({
        type: "library",
        command: "update anime list",
        data: { newUsername: username, listType: listProviders[type].commandType }
    });
}

// Keep a snapshot of the requested list until its result or timeout arrives
function loadList(list) {
    if (pendingListLoad || !list.username.trim()) return;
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
    $listBody.children(".qllRow").each(function () {
        const list = $(this).data("list");
        const loading = pendingListLoad !== null && listsMatch(list, pendingListLoad.list);
        $(this).find(".qllLoadingSpinner").toggleClass("hidden", !loading);
    });
}

// Apply statuses and remove other lists only after a successful load
function handleListUpdateResult(result) {
    queueMicrotask(refreshListSelection);
    // Removal replies share this event and must not finish a later load.
    if (result.message === "setting_window.anime_list.update_messages.list_removed") return;
    const list = clearPendingListLoad();
    if (!list) return;
    if (!result.success) {
        messageDisplayer.displayMessage("Update Unsuccessful", localizationHandler.translate(result.message));
        return;
    }
    listProviders[list.type].$username.val(list.username);
    applyListStatuses(list);
    for (const type of Object.keys(listProviders)) {
        if (type !== list.type) removeProviderList(type);
    }
}

// Remove a provider only when AMQ currently has an imported list for it
function removeProviderList(type) {
    const provider = listProviders[type];
    if (!provider.$lastUpdate.text()) return;
    provider.$username.val("");
    sendListUpdate(type, "");
}

// Clear all active lists from any of the existing clear controls
function clearCurrentLists() {
    clearPendingListLoad();
    for (const type of Object.keys(listProviders)) {
        removeProviderList(type);
    }
    refreshListSelection();
    messageDisplayer.displayMessage("Current List Cleared");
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
    if (imported.savedLists.length !== value.savedLists.length || imported.savedLists.some(list => !list.username)) {
        throw new Error("Each list needs a username and a supported list provider.");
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
        selectedColor = settings.selectedColor;
        autoUpdateOnLogin = settings.autoUpdateOnLogin;
        hotkeyController.setBindings(settings.hotKeys);
        updateSettingsControls();
        applySelectedColor();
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
        settings.hotKeys = prepareImportedHotkeys(imported.hotKeys);
        settings.selectedColor = imported.selectedColor;
        settings.autoUpdateOnLogin = imported.autoUpdateOnLogin;
    }
    return settings;
}

// Prepare the same bindings that setBindings would apply after saving
function prepareImportedHotkeys(value) {
    const imported = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    const bindings = {};
    for (const [action, fallback] of Object.entries(hotkeyController.defaults)) {
        bindings[action] = Object.hasOwn(imported, action)
            ? HotkeyController.normalizeBinding(imported[action])
            : fallback;
    }
    return bindings;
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
        selectedColor: "#4497ea",
        autoUpdateOnLogin: false,
        savedLists: []
    };
    if (typeof value.selectedColor === "string") settings.selectedColor = value.selectedColor;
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

// Keep known providers, string fields, and boolean status flags
function normalizeSavedList(value) {
    if (!value || typeof value.username !== "string") return null;
    if (typeof value.type !== "string" || !Object.hasOwn(listProviders, value.type)) return null;
    const list = {
        username: value.username,
        type: value.type,
        comment: typeof value.comment === "string" ? value.comment : ""
    };
    for (const key of Object.keys(listStatuses)) {
        list[key] = value[key] === true;
    }
    return list;
}

// Collect the individual persisted globals for storage and exports
function getSettingsData() {
    return { savedLists, hotKeys: hotkeyController.bindings, selectedColor, autoUpdateOnLogin };
}

// Save the current settings or a prepared backup before applying it
function saveSettings(settings = getSettingsData()) {
    localStorage.setItem(storageKey, JSON.stringify(settings));
}

// Keep layout rules scoped to this script and dynamic color in one CSS variable
function applyStyles() {
    const css = /*css*/ `
        #quickLoadListsWindow .modal-header {
            height: 74px;
            padding: 0;
        }
        #quickLoadListsWindow .qllHeaderRow {
            display: flex;
            align-items: center;
            gap: 12px;
            height: 45px;
            padding: 0 15px 0 10px;
        }
        #quickLoadListsWindow .modal-header h2 {
            margin: 0;
            font-size: 22px;
            text-align: left;
        }
        #quickLoadListsWindow .qllHeaderActions {
            display: flex;
            flex: none;
            align-items: center;
            gap: 8px;
            margin-left: auto;
        }
        #quickLoadListsWindow .qllHeaderButton,
        #quickLoadListsWindow .qllLoadListButton {
            padding: 0;
            border: 0;
            background: transparent;
            color: inherit;
            font: inherit;
            cursor: pointer;
        }
        #quickLoadListsWindow .qllHeaderButton {
            font-size: 22px;
            line-height: 1;
        }
        #quickLoadListsWindow .qllClearButton {
            font-size: 23px;
        }
        #quickLoadListsWindow .qllCloseButton {
            font-size: 25px;
        }
        #quickLoadListsWindow .qllHeaderButton:hover {
            opacity: 0.7;
        }
        #quickLoadListsWindow .tabContainer {
            border-bottom: none;
        }
        #quickLoadListsWindow .tabContainer > button.tab {
            background: transparent;
            border: 0;
            padding-left: 0;
        }
        #quickLoadListsWindow .tabContainer > button.tab:first-child {
            padding-left: 20px;
        }
        #quickLoadListsWindow .tabContainer .tab::before {
            box-shadow: none;
        }
        #qllGameSettingsControls {
            margin-top: 15px;
            text-align: center;
        }
        #qllGameSettingsControls .qllGameSettingsTitle {
            margin-bottom: 5px;
            font-weight: bold;
        }
        #qllGameSettingsControls .qllGameSettingsActions {
            display: flex;
            justify-content: center;
            gap: 8px;
        }
        #qllTable {
            margin-top: 8px;
        }
        #qllTable .qllRow {
            height: 18px;
            white-space: nowrap;
        }
        #qllTable th,
        #qllTable td {
            padding: 0;
            line-height: normal;
            vertical-align: middle;
        }
        #qllTable th {
            padding-bottom: 5px;
            font-weight: bold;
        }
        #qllTable .qllLoadListButton {
            text-align: left;
            white-space: nowrap;
        }
        #qllTable .username {
            padding-left: 10px;
        }
        #qllTable .qllLoadListButton:hover {
            text-shadow: 0 0 5px var(--qll-selected-color);
        }
        #qllTable .qllRow.selected .username {
            color: var(--qll-selected-color);
        }
        #qllTable .type {
            padding-left: 15px;
            font-weight: bold;
            white-space: nowrap;
        }
        #qllTable .status {
            padding-left: 10px;
            white-space: nowrap;
        }
        #qllTable .status span {
            padding-left: 5px;
            font-weight: bold;
        }
        #qllTable .comment {
            padding-left: 15px;
        }
        #qllTable .qllLoadingSpinner {
            margin-left: 10px;
        }
        #qllEditContainer {
            padding: 6px;
        }
        #quickLoadListsWindow .qllEditorToolbar {
            display: flex;
            gap: 4px;
            margin-bottom: 8px;
        }
        #qllEditTable {
            display: flex;
            flex-direction: column;
            gap: 4px;
        }
        #qllEditTable .qllEditRow {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 4px;
        }
        #qllEditTable .qllStatusButtons {
            display: flex;
            flex: none;
            gap: 4px;
        }
        #qllEditTable button {
            margin: 0;
        }
        #qllEditTable .qllDragHandle {
            flex: none;
            padding: 7px 8px;
            font-size: 20px;
            line-height: 1;
            cursor: grab;
            user-select: none;
        }
        #qllEditTable .qllDragHandle:hover,
        #qllEditTable .qllDragging {
            opacity: 0.7;
        }
        #qllEditTable .qllDragHandle:active {
            cursor: grabbing;
        }
        #qllEditTable input,
        #qllEditTable select {
            display: inline-block;
            color: black;
        }
        #qllEditTable input.username {
            flex: 1 1 120px;
            width: 120px;
            min-width: 100px;
            padding: 6px 8px;
        }
        #qllEditTable select.type {
            flex: 0 0 125px;
            width: 125px;
            padding: 6px 4px;
        }
        #qllEditTable input.comment {
            flex: 2 1 180px;
            width: 180px;
            min-width: 120px;
            padding: 6px 8px;
        }
        #qllEditTable button.status {
            width: 30px;
            padding: 6px 0;
        }
        #qllEditTable button.status[data-enabled="false"] {
            opacity: 0.5;
        }
        #qllEditTable button.delete {
            width: 34px;
            padding: 6px 0;
        }
        #qllSettingsContainer {
            padding: 10px;
        }
        #quickLoadListsWindow .qllSettingsRow {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 8px;
            margin-top: 10px;
        }
        #quickLoadListsWindow .qllSettingsRow label {
            margin: 0;
            font-weight: normal;
        }
        #quickLoadListsWindow .qllCheckboxLabel {
            display: flex;
            align-items: center;
            gap: 6px;
            cursor: pointer;
        }
        #qllAutoUpdateOnLogin {
            width: 15px;
            height: 15px;
            margin: 0;
        }
        #qllSelectedColor {
            width: 60px;
            color: black;
        }
        #qllImportFile {
            display: none;
        }
        #qllHotkeyTable th {
            padding: 0 20px 5px 0;
            font-weight: bold;
        }
        #qllHotkeyTable td {
            padding: 2px 20px 2px 0;
        }
        #qllHotkeyTable button.hk-clear {
            margin-left: 6px;
            padding: 0;
            border: 0;
            background: transparent;
            box-shadow: none;
            color: inherit;
            cursor: pointer;
        }
        #qllHotkeyTable button.hk-clear:hover {
            opacity: 0.7;
        }
        #qllHotkeyTable button.hk-input {
            width: 200px;
            color: black;
            cursor: pointer;
            user-select: none;
        }
        #qllHotkeyTable button.hk-input.unset {
            color: gray;
        }
    `;
    let style = document.getElementById("quickLoadListsStyle");
    if (style) {
        style.textContent = css.trim();
    }
    else {
        style = document.createElement("style");
        style.id = "quickLoadListsStyle";
        style.textContent = css.trim();
        document.head.appendChild(style);
    }
}


// Manage hotkey bindings, recording, and settings editor.
class HotkeyController {
    static bindingTypes = { key: "string", ctrl: "boolean", alt: "boolean", shift: "boolean" };

    static normalizeKey(key) {
        const uppercase = key.toUpperCase();
        if ([...key].length === 1 && [...uppercase].length !== 1) return key;
        return uppercase;
    }

    // Keep valid fields and silently replace invalid values with defaults.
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

    // Restore known actions and discard unrecognized saved entries.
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

    setBindings(value) {
        const imported = value && typeof value === "object" && !Array.isArray(value) ? value : {};
        this.stopRecording();

        for (const [action] of this.entries) {
            this.bindings[action] = Object.hasOwn(imported, action)
                ? HotkeyController.normalizeBinding(imported[action])
                : { ...this.defaults[action] };
        }
        this.refreshEditors();
    }

    handleKeydown = event => {
        if (this.recording || !this.isSupportedEvent(event)) return;
        const key = HotkeyController.normalizeKey(event.key);

        // All matches intentionally run, including while typing and on repeated keydowns.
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
