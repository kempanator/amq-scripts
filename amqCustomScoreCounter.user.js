// ==UserScript==
// @name         AMQ Custom Score Counter
// @namespace    https://github.com/kempanator
// @version      0.9
// @description  Adds a user interface to keep track of custom score game modes
// @author       kempanator
// @match        https://*.animemusicquiz.com/*
// @grant        none
// @require      https://github.com/joske2865/AMQ-Scripts/raw/master/common/amqScriptInfo.js
// @require      https://github.com/joske2865/AMQ-Scripts/raw/master/common/amqWindows.js
// @downloadURL  https://github.com/kempanator/amq-scripts/raw/main/amqCustomScoreCounter.user.js
// @updateURL    https://github.com/kempanator/amq-scripts/raw/main/amqCustomScoreCounter.user.js
// ==/UserScript==

"use strict";
if (typeof Listener === "undefined") return;

let teams = {};
let soloBonus = 0;
let scoreMap = {};
const scoreTableSort = { column: "team", ascending: true };
let cscWindow;
let hotkeyController;
let $teamTableBody;
let $scoreTableBody;
let $scoreMapHead;
let $scoreMapBody;

const scorePresets = {
    "-": {
        soloBonus: 0,
        scoreMap: {}
    },
    yashadox: {
        teamSize: 4,
        soloBonus: 1,
        scoreMap: {
            1: { 0: 0, 1: 1 },
            2: { 0: 0, 1: 1, 2: 1.75 },
            3: { 0: 0, 1: 1, 2: 1.75, 3: 2.25 },
            4: { 0: 0, 1: 1, 2: 1.75, 3: 2.25, 4: 2.5 }
        }
    }
};

const hotkeyActions = {
    cscWindow: {
        label: "Open This Window",
        run: toggleWindow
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

// Restore bindings after the hotkey class has been defined
function initializeState() {
    const settings = loadSettings();
    hotkeyController = new HotkeyController({
        actions: hotkeyActions,
        savedBindings: settings.hotKeys,
        onChange: saveSettings
    });
}

// Build the interface before attaching controls and game listeners
function setup() {
    createWindow();
    createQuizButton();
    bindWindowControls();
    bindGameListeners();
    hotkeyController.renderTable(document.querySelector("#cscHotkeyTable tbody"));
    hotkeyController.start();
    renderTeamTable();
    renderScoreMap();
    switchTab("cscTeam");
    applyStyles();
    registerScriptInfo();
}

// Keep the window layout separate from its event handlers
function createWindow() {
    cscWindow = new AMQWindow({
        id: "cscWindow",
        title: "",
        width: 420,
        height: 300,
        minWidth: 300,
        minHeight: 90,
        zIndex: 1060,
        resizable: true,
        draggable: true
    });
    cscWindow.addPanel({
        id: "cscPanel",
        width: 1.0,
        height: "100%",
        scrollable: { x: true, y: true }
    });
    cscWindow.window.find(".modal-header").html(/*html*/`
        <button type="button" class="cscCloseButton" title="Close">
            <i class="fa fa-times" aria-hidden="true"></i>
        </button>
        <h2>Custom Score Counter</h2>
        <nav id="cscTabContainer" class="tabContainer">
            <button type="button" id="cscTeamTab" class="tab clickAble" data-tab="cscTeam"><span>Teams</span></button>
            <button type="button" id="cscScoreTab" class="tab clickAble" data-tab="cscScore"><span>Score</span></button>
            <button type="button" id="cscSettingsTab" class="tab clickAble" data-tab="cscSettings"><span>Settings</span></button>
        </nav>
    `);
    cscWindow.panels[0].panel.append(/*html*/`
        <div id="cscTeamContainer" class="tabSection" data-tab="cscTeam">
            <div class="cscToolbar">
                <div class="cscButtonGroup">
                    <button type="button" id="cscResetButton">Reset</button>
                    <button type="button" id="cscShuffleButton">Shuffle</button>
                    <button type="button" id="cscImportButton">Import</button>
                </div>
                <label class="cscField" for="cscTeamSizeInput">
                    Team size:
                    <input id="cscTeamSizeInput" type="number" min="1" max="99" value="4">
                </label>
                <button type="button" id="cscToChatButton">To Chat</button>
            </div>
            <table id="cscTeamTable">
                <thead><tr><th scope="col">Name</th><th scope="col" class="team">Team #</th></tr></thead>
                <tbody></tbody>
            </table>
        </div>
        <div id="cscScoreContainer" class="tabSection" data-tab="cscScore">
            <table id="cscScoreTable">
                <thead>
                    <tr>
                        <th scope="col" class="team" data-sort="team">Team</th>
                        <th scope="col" class="correct" data-sort="correct">Correct</th>
                        <th scope="col" class="score" data-sort="score">Score</th>
                    </tr>
                </thead>
                <tbody></tbody>
            </table>
        </div>
        <div id="cscSettingsContainer" class="tabSection" data-tab="cscSettings">
            <div class="cscToolbar">
                <label class="cscField" for="cscPresetSelect">
                    Preset:
                    <select id="cscPresetSelect"></select>
                </label>
                <label class="cscField" for="cscSoloBonusInput">
                    Solo Bonus:
                    <input id="cscSoloBonusInput" type="text">
                </label>
            </div>
            <table id="cscScoreMapTable"><thead></thead><tbody></tbody></table>
            <table id="cscHotkeyTable">
                <thead><tr><th scope="col">Action</th><th scope="col">Keybind</th></tr></thead>
                <tbody></tbody>
            </table>
        </div>
    `);
    for (const name of Object.keys(scorePresets)) {
        $("#cscPresetSelect").append($("<option>", { value: name, text: name }));
    }
    $teamTableBody = $("#cscTeamTable tbody");
    $scoreTableBody = $("#cscScoreTable tbody");
    $scoreMapHead = $("#cscScoreMapTable thead");
    $scoreMapBody = $("#cscScoreMapTable tbody");
}

// Expose the same window action in the quiz options bar
function createQuizButton() {
    const $button = $(`
        <button id="qpCSC" type="button" class="clickAble qpOption">
            <i class="fa fa-plus qpMenuItem" aria-hidden="true"></i>
            <span class="sr-only">Custom Score Counter</span>
        </button>
    `).on("click", toggleWindow);
    addHoverHelp($button, { content: "Custom Score Counter" });
    $("#qpOptionContainer > div").append($button);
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

// Attach controls once and delegate events for rows that are rebuilt
function bindWindowControls() {
    cscWindow.window.find(".cscCloseButton").on("click", () => cscWindow.close());
    $("#cscTabContainer").on("click", ".tab[data-tab]", event => {
        switchTab(event.currentTarget.dataset.tab);
    });
    $("#cscResetButton").on("click", () => replaceTeams({}));
    $("#cscShuffleButton").on("click", shuffleTeams);
    $("#cscImportButton").on("click", promptTeamImport);
    $("#cscToChatButton").on("click", sendTeamsToChat);
    $("#cscTeamSizeInput").on("change", () => renderScoreMap());
    $("#cscPresetSelect").on("change", function () {
        applyScorePreset(this.value);
    });
    $("#cscSoloBonusInput").on("change", function () {
        soloBonus = parseFloat(this.value) || 0;
    });
    $teamTableBody.on("change", "input", readTeamAssignments);
    $teamTableBody.on("keydown", "input", navigateTeamInputs);
    $scoreMapBody.on("change", "input", readScoreMap);
    $("#cscScoreTable thead").on("click", "th[data-sort]", event => {
        changeTableSort(scoreTableSort, event.currentTarget.dataset.sort);
        renderScoreTable();
    });
}

// Keep game callbacks focused on roster changes, commands, and scoring
function bindGameListeners() {
    bindGameListener("game chat update", data => {
        for (const message of data.messages) handleChatMessage(message);
    });
    bindGameListener("Game Chat Message", handleChatMessage);
    bindGameListener("Game Starting", resetScores);
    bindGameListener("Join Game", handleRoomJoined);
    bindGameListener("Spectate Game", handleRoomJoined);
    bindGameListener("Player Changed To Spectator", refreshLobbyRoster, { afterClient: true });
    bindGameListener("Spectator Change To Player", refreshLobbyRoster, { afterClient: true });
    bindGameListener("answer results", scoreAnswerResults, { afterClient: true });
}

// Bind a game event, optionally waiting for AMQ's synchronous handlers to finish
function bindGameListener(eventName, handler, { afterClient = false } = {}) {
    const callback = afterClient
        ? data => queueMicrotask(() => handler(data))
        : handler;

    new Listener(eventName, callback).bindListener();
}

// Share the open action between chat, the quiz button, and the hotkey
function toggleWindow() {
    if (cscWindow.isVisible()) cscWindow.close();
    else cscWindow.open();
}

// Only the local player's exact command controls this window
function handleChatMessage(message) {
    if (message.sender !== selfName || message.message !== "/csc") return;
    toggleWindow();
}

// Joining a lobby and joining a running quiz provide different player lists
function handleRoomJoined(data) {
    const players = data.players || data.quizState?.players;
    if (players) renderTeamTable(players);
}

// Rebuild the team editor from AMQ's current lobby roster
function refreshLobbyRoster() {
    renderTeamTable(Object.values(lobby.players));
}

// Use the active game view's player objects for team operations
function getPlayers() {
    if (lobby.inLobby) return Object.values(lobby.players);
    if (quiz.inQuiz) return Object.values(quiz.players);
    return [];
}

// Membership follows the first matching team when imported lists overlap
function findPlayerTeam(name) {
    return Object.values(teams).find(team => team.players.includes(name));
}

// Build the same team record for manual, shuffled, and imported assignments
function addPlayerToTeam(teamMap, teamNumber, name) {
    if (!Object.hasOwn(teamMap, teamNumber)) {
        teamMap[teamNumber] = { number: teamNumber, players: [], correct: 0, score: 0 };
    }
    teamMap[teamNumber].players.push(name);
}

// Replace assignments and refresh both views so removed teams leave no stale scores
function replaceTeams(nextTeams, players = getPlayers()) {
    teams = nextTeams;
    renderTeamTable(players);
    renderScoreTable();
}

// Sort a copy so rendering never reorders a game-owned player list
function renderTeamTable(players = getPlayers()) {
    $teamTableBody.empty();
    const sortedPlayers = [...players].sort((a, b) => a.name.localeCompare(b.name));
    for (const player of sortedPlayers) {
        const team = findPlayerTeam(player.name);
        const $teamInput = $("<input>", { type: "text" }).val(team?.number ?? "");
        const $row = $("<tr>")
            .append($("<td>", { class: "name", text: player.name }))
            .append($("<td>", { class: "team" }).append($teamInput));
        $teamTableBody.append($row);
    }
}

// Editing assignments starts fresh scores without replacing the focused input
function readTeamAssignments() {
    const nextTeams = {};
    for (const row of $teamTableBody.children("tr")) {
        const $row = $(row);
        const teamNumber = $row.find("input").val();
        if (isNaN(teamNumber) || teamNumber <= 0) continue;
        addPlayerToTeam(nextTeams, teamNumber, $row.find("td.name").text());
    }
    teams = nextTeams;
    renderScoreTable();
}

// Preserve arrow and Enter navigation within the team-number inputs
function navigateTeamInputs(event) {
    let direction;
    if (event.key === "ArrowUp") direction = -1;
    else if (event.key === "ArrowDown" || event.key === "Enter") direction = 1;
    else return;

    const $inputs = $teamTableBody.find("input");
    const nextIndex = $inputs.index(event.currentTarget) + direction;
    if (nextIndex < 0 || nextIndex >= $inputs.length) return;
    $inputs.eq(nextIndex).trigger("focus");
}

// Distribute shuffled players evenly while keeping the requested maximum team size
function shuffleTeams() {
    const teamSize = parseInt($("#cscTeamSizeInput").val());
    if (isNaN(teamSize) || teamSize < 1) return;

    const players = getPlayers();
    const teamCount = Math.ceil(players.length / teamSize);
    const shuffledPlayers = shuffleArray([...players]);
    const nextTeams = {};
    for (let index = 0; index < shuffledPlayers.length; index++) {
        const teamNumber = index % teamCount + 1;
        addPlayerToTeam(nextTeams, teamNumber, shuffledPlayers[index].name);
    }
    replaceTeams(nextTeams, players);
}

// Keep the import prompt separate from the individual import sources
async function promptTeamImport() {
    const result = await Swal.fire({
        title: "Select Import Method",
        input: "select",
        inputOptions: { 1: "From Chat", 2: "From Lobby Settings", 3: "Text" },
        showCancelButton: true,
        cancelButtonText: "Cancel",
        allowOutsideClick: true
    });
    switch (result.value) {
        case "1":
            importTeamsFromChat();
            break;
        case "2":
            importTeamsFromLobby();
            break;
        case "3":
            messageDisplayer.displayMessage("not implemented yet");
            break;
    }
}

// Use AMQ's raw team identifier instead of localized lobby display text
function importTeamsFromLobby() {
    const teamSize = parseInt(hostModal.$teamSize.val()) || 0;
    if (teamSize <= 1) {
        messageDisplayer.displayMessage("Invalid team players", "Set the quiz to team mode and this script will import those values");
        return;
    }
    const players = getPlayers();
    const nextTeams = {};
    for (const player of players) {
        const teamNumber = lobby.inLobby
            ? Number(player.lobbySlot.$TEAM_DISPLAY_TEXT.attr("data-i18n"))
            : player.teamNumber;
        if (teamNumber) addPlayerToTeam(nextTeams, teamNumber, player.name);
    }
    $("#cscTeamSizeInput").val(teamSize);
    renderScoreMap();
    replaceTeams(nextTeams, players);
}

// Read the latest contiguous team listing, keeping its newest entry for each team
function importTeamsFromChat() {
    const nextTeams = {};
    const messages = $("#gcMessageContainer .gcMessage").toArray().reverse();
    for (const message of messages) {
        const match = /^Team ([0-9]+):(.+) - -?[0-9]+(?:\.[0-9]+)?$/.exec($(message).text());
        if (!match) {
            if (Object.keys(nextTeams).length) break;
            continue;
        }
        const teamNumber = parseInt(match[1]);
        if (Object.hasOwn(nextTeams, teamNumber)) continue;
        const names = match[2].split(/[\s,]+/).filter(Boolean);
        nextTeams[teamNumber] = { number: teamNumber, players: names, correct: 0, score: 0 };
    }
    const importedTeams = Object.values(nextTeams);
    if (!importedTeams.length) {
        messageDisplayer.displayMessage("Error", "Couldn't find team list in chat");
        return;
    }
    const teamSize = Math.max(...importedTeams.map(team => team.players.length));
    $("#cscTeamSizeInput").val(teamSize);
    renderScoreMap();
    replaceTeams(nextTeams);
}

// Keep the existing team-message format shared by chat export and import
function sendTeamsToChat() {
    for (const team of Object.values(teams)) {
        socket.sendCommand({
            type: "lobby",
            command: "game chat message",
            data: {
                msg: `Team ${team.number}: ${team.players.join(", ")} - ${team.score}`,
                teamMessage: false
            }
        });
    }
}

// Count assigned correct answers before applying each team's scoring rule
function scoreAnswerResults(data) {
    if (!quiz.inQuiz) return;
    const teamList = Object.values(teams);
    if (!teamList.length) return;

    const correctByTeam = {};
    for (const team of teamList) correctByTeam[team.number] = 0;
    let totalCorrect = 0;
    let lastCorrectTeam;
    for (const result of data.players) {
        if (!result.correct) continue;
        const name = quiz.players[result.gamePlayerId]?.name;
        const team = findPlayerTeam(name);
        if (!team) continue;
        team.correct++;
        correctByTeam[team.number]++;
        totalCorrect++;
        lastCorrectTeam = team;
    }
    for (const team of teamList) {
        const correctCount = correctByTeam[team.number];
        const roundScore = scoreMap[team.players.length]?.[correctCount] ?? 0;
        team.score += roundScore;
    }
    // Unassigned players do not affect the original solo-bonus rule
    if (soloBonus && totalCorrect === 1) lastCorrectTeam.score += soloBonus;
    renderScoreTable();
}

// Apply the selected numeric sort without changing the underlying team order
function renderScoreTable() {
    $scoreTableBody.empty();
    const { column, ascending } = scoreTableSort;
    const key = column === "team" ? "number" : column;
    const sortedTeams = Object.values(teams);
    sortedTeams.sort((first, second) => compareSortValues(first[key], second[key], ascending));
    for (const team of sortedTeams) {
        const $row = $("<tr>")
            .append($("<td>", { text: `${team.number}: ${team.players.join(", ")}` }))
            .append($("<td>", { class: "correct", text: team.correct }))
            .append($("<td>", { class: "score", text: team.score }));
        $scoreTableBody.append($row);
    }
}

// Select a column, toggle its direction, or reset the sort
function changeTableSort(sort, column = null) {
    if (column === null || sort.column !== column) {
        sort.column = column;
        sort.ascending = true;
        return;
    }
    sort.ascending = !sort.ascending;
}

// Compare populated values in either direction and keep missing values last
function compareSortValues(first, second, ascending, compare) {
    const firstMissing = first === null || first === undefined || first === "";
    const secondMissing = second === null || second === undefined || second === "";
    if (firstMissing && secondMissing) return 0;
    if (firstMissing) return 1;
    if (secondMissing) return -1;

    let comparison;
    if (compare) {
        comparison = compare(first, second);
    }
    else if (typeof first === "string") {
        comparison = first.localeCompare(second);
    }
    else {
        comparison = first - second;
    }
    return ascending ? comparison : -comparison;
}

// A new game clears totals while retaining assignments and scoring rules
function resetScores() {
    for (const team of Object.values(teams)) {
        team.correct = 0;
        team.score = 0;
    }
    renderScoreTable();
}

// Label each scoring input with its rule instead of inferring a flattened position
function renderScoreMap() {
    $scoreMapHead.empty();
    $scoreMapBody.empty();
    const teamSize = parseInt($("#cscTeamSizeInput").val());
    if (isNaN(teamSize) || teamSize < 1) return;

    const $heading = $("<th>", { colspan: teamSize + 2, text: "# Correct" });
    const $columnHeaders = $("<tr>").append($("<th>"));
    $scoreMapHead.append($("<tr>").append($heading));
    for (let correctCount = 0; correctCount <= teamSize; correctCount++) {
        $columnHeaders.append($("<th>", { scope: "col", text: correctCount }));
    }
    $scoreMapHead.append($columnHeaders);
    for (let playerCount = 1; playerCount <= teamSize; playerCount++) {
        const $row = $("<tr>").append($("<th>", { scope: "row", text: playerCount + "P" }));
        for (let correctCount = 0; correctCount <= teamSize; correctCount++) {
            const $cell = $("<td>");
            if (correctCount <= playerCount) {
                const $input = $("<input>", {
                    type: "text",
                    "data-team-size": playerCount,
                    "data-correct-count": correctCount
                }).val(scoreMap[playerCount]?.[correctCount] ?? "");
                $cell.append($input);
            }
            $row.append($cell);
        }
        $scoreMapBody.append($row);
    }
}

// Preserve parseFloat scoring rules, treating empty or invalid cells as zero
function readScoreMap() {
    const $inputs = $scoreMapBody.find("input");
    if (!$inputs.length) return;
    const nextScoreMap = {};
    for (const input of $inputs) {
        const { teamSize, correctCount } = input.dataset;
        if (!Object.hasOwn(nextScoreMap, teamSize)) nextScoreMap[teamSize] = {};
        nextScoreMap[teamSize][correctCount] = parseFloat(input.value) || 0;
    }
    scoreMap = nextScoreMap;
}

// Copy preset rules so later cell edits cannot modify the preset definition
function applyScorePreset(name) {
    const preset = scorePresets[name];
    soloBonus = preset.soloBonus;
    scoreMap = {};
    for (const [teamSize, scores] of Object.entries(preset.scoreMap)) {
        scoreMap[teamSize] = { ...scores };
    }
    $("#cscSoloBonusInput").val(soloBonus || "");
    if (preset.teamSize) $("#cscTeamSizeInput").val(preset.teamSize);
    renderScoreMap();
}

// Select tabs through their explicit data attributes
function switchTab(tabKey) {
    const $tabRoot = cscWindow.window;
    $tabRoot.find(".tab").removeClass("selected");
    $tabRoot.find(".tabSection").hide();
    $tabRoot.find(`.tab[data-tab="${tabKey}"]`).addClass("selected");
    $tabRoot.find(`.tabSection[data-tab="${tabKey}"]`).show();
}

// Register script information for the installed userscripts menu
function registerScriptInfo() {
    AMQ_addScriptData({
        name: "Custom Score Counter",
        author: "kempanator",
        version: GM_info.script.version,
        link: "https://github.com/kempanator/amq-scripts/raw/main/amqCustomScoreCounter.user.js",
        description: `
            <p>Type /csc or click the + button in the options bar during quiz to open the custom score counter user interface</p>
        `
    });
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

// Keep persisted hotkeys separate from the session's teams and scoring rules
function loadSettings() {
    const settings = {};
    const savedSettings = readStorageObject("customScoreCounter");
    settings.hotKeys = savedSettings.hotKeys;
    return settings;
}

// Save bindings using the existing storage record
function saveSettings() {
    localStorage.setItem("customScoreCounter", JSON.stringify({
        hotKeys: hotkeyController.bindings
    }));
}

// Keep window layout and control spacing in one scoped stylesheet
function applyStyles() {
    const css = /*css*/`
        #qpCSC {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 30px;
            height: 100%;
            margin: 0 5px 0 0;
            padding: 0;
            border: 0;
            background: transparent;
            color: inherit;
        }
        #qpCSC:hover {
            opacity: 0.7;
        }
        #qpCSC .qpMenuItem {
            margin-top: 0;
        }
        #cscWindow .modal-header {
            height: 74px;
            padding: 0;
            line-height: normal;
        }
        #cscWindow .modal-header h2 {
            display: block;
            height: 45px;
            margin: 0;
            padding: 10px;
            font-size: 22px;
            text-align: left;
        }
        #cscWindow .cscCloseButton {
            position: absolute;
            top: 8px;
            right: 15px;
            padding: 0;
            border: 0;
            background: transparent;
            color: inherit;
            font-size: 25px;
            cursor: pointer;
        }
        #cscWindow .cscCloseButton:hover {
            opacity: 0.7;
        }
        #cscTabContainer > button.tab {
            background: transparent;
            border: 0;
            padding-left: 0;
            color: inherit;
        }
        #cscTabContainer > button.tab:first-child {
            padding-left: 20px;
        }
        #cscWindow .tabSection {
            padding: 10px;
        }
        #cscWindow input, #cscWindow button, #cscWindow select {
            color: black;
        }
        #cscWindow button {
            user-select: none;
        }
        #cscWindow input {
            width: 40px;
        }
        #cscWindow .cscToolbar, #cscWindow .cscButtonGroup {
            display: flex;
            align-items: center;
            flex-wrap: wrap;
        }
        #cscWindow .cscToolbar {
            gap: 8px 15px;
        }
        #cscWindow .cscButtonGroup {
            gap: 5px;
        }
        #cscWindow .cscField {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            margin: 0;
            font-weight: normal;
            white-space: nowrap;
        }
        #cscPresetSelect {
            padding: 4px 2px;
        }
        #cscTeamTable, #cscScoreMapTable {
            margin-top: 10px;
        }
        #cscTeamTable th, #cscScoreTable th, #cscHotkeyTable th {
            font-weight: bold;
        }
        #cscTeamTable .team {
            padding-left: 10px;
        }
        #cscScoreTable th[data-sort] {
            cursor: pointer;
        }
        #cscScoreTable .correct, #cscScoreTable .score {
            padding-left: 10px;
            text-align: right;
        }
        #cscScoreMapTable thead th {
            text-align: center;
        }
        #cscScoreMapTable tbody th {
            padding-right: 5px;
            font-weight: normal;
        }
        #cscScoreMapTable input {
            margin: 2px;
        }
        #cscHotkeyTable {
            margin-top: 20px;
        }
        #cscHotkeyTable th {
            padding: 0 20px 5px 0;
        }
        #cscHotkeyTable td {
            padding: 2px 20px 2px 0;
        }
        #cscHotkeyTable button.hk-clear {
            margin-left: 6px;
            padding: 0;
            border: 0;
            background: transparent;
            box-shadow: none;
            color: inherit;
            cursor: pointer;
        }
        #cscHotkeyTable button.hk-clear:hover {
            opacity: 0.7;
        }
        #cscHotkeyTable button.hk-input {
            width: 200px;
            color: black;
            cursor: pointer;
        }
        #cscHotkeyTable button.hk-input.unset {
            color: gray;
        }
    `;
    let style = document.getElementById("customScoreCounterStyle");
    if (!style) {
        style = document.createElement("style");
        style.id = "customScoreCounterStyle";
        document.head.appendChild(style);
    }
    style.textContent = css.trim();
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
