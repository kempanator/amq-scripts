// ==UserScript==
// @name         AMQ New Game Mode UI
// @namespace    https://github.com/kempanator
// @version      0.37
// @description  Adds a user interface to new game mode to keep track of guesses
// @author       kempanator
// @match        https://*.animemusicquiz.com/*
// @grant        none
// @require      https://github.com/joske2865/AMQ-Scripts/raw/master/common/amqScriptInfo.js
// @require      https://github.com/joske2865/AMQ-Scripts/raw/master/common/amqWindows.js
// @downloadURL  https://github.com/kempanator/amq-scripts/raw/main/amqNewGameModeUI.user.js
// @updateURL    https://github.com/kempanator/amq-scripts/raw/main/amqNewGameModeUI.user.js
// ==/UserScript==

"use strict";
if (typeof Listener === "undefined") return;

let ngmWindow;
let answerTimes = {}; // Milliseconds, indexed by game player ID
let teamAnswers = {}; // Answer text and reveal time, indexed by game player ID
let teamMembers = []; // Ordered runtime records containing each teammate's counts and half-point flag
let countButtons = [];
let correctGuessCount = 0;
let selfCountTimeoutId = null;
let halfPointMode = false;
let autoTrackGuesses = false;
let autoSubmitOwnCount = false;
let countChatMode = "off";
let answerValidationMode = "normal";
let hotkeyController;

const countChatModes = ["off", "team", "public"];
const answerValidationModes = ["none", "normal", "strict"];

const hotkeyActions = {
    ngmWindow: {
        label: "Open This Window",
        run: toggleWindow
    },
    statusPlus: {
        label: "Send + to Team Chat",
        enabled: canSendChatHotkey,
        run: () => sendChatMessage("+", true)
    },
    statusTilde: {
        label: "Send ~ to Team Chat",
        enabled: canSendChatHotkey,
        run: () => sendChatMessage("~", true)
    },
    statusMinus: {
        label: "Send - to Team Chat",
        enabled: canSendChatHotkey,
        run: () => sendChatMessage("-", true)
    },
    sendTeamCounts: {
        label: "Send Current Team Counts",
        enabled: event => canSendChatHotkey(event) && hasValidCounters(),
        run: () => sendTeamCounts(true)
    }
};

// HTML for SVG icons
const minusSvg = `
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true">
        <line x1="6" y1="10" x2="14" y2="10"/>
    </svg>`;

const tildeSvg = `
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true">
        <path d="M4 10 q3 -4 6 0 t6 0"/>
    </svg>`;

const plusSvg = `
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true">
        <line x1="10" y1="6" x2="10" y2="14"/>
        <line x1="6" y1="10" x2="14" y2="10"/>
    </svg>`;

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
    hotkeyController = new HotkeyController({
        actions: hotkeyActions,
        savedBindings: settings.hotKeys,
        onChange: saveSettings
    });
}

// Build the UI before subscribing to game events
function setup() {
    createWindow();
    createQuizMenuButton();
    bindWindowControls();
    setupPopovers();
    updateControlStates();
    applyStyles();
    hotkeyController.renderTable(document.querySelector("#ngmHotkeyTable tbody"));
    hotkeyController.start();
    bindGameListeners();
    registerScriptInfo();
}

// Keep event registration separate from round processing and rendering
function bindGameListeners() {
    bindGameListener("game chat update", data => data.messages.forEach(handleChatMessage));
    bindGameListener("Game Chat Message", handleChatMessage);
    bindGameListener("Game Starting", handleGameStart);
    bindGameListener("Join Game", handleGameJoin);
    bindGameListener("Spectate Game", clearGameState);
    bindGameListener("quiz over", clearGameState);
    bindGameListener("play next song", handleNextSong);
    bindGameListener("team member answer", handleTeamAnswer);
    bindGameListener("player answered", recordAnswerTimes);
    bindGameListener("player answers", attachAnswerTimes);
    bindGameListener("answer results", handleAnswerResults, { afterClient: true });
}

// Bind a game event, optionally waiting for AMQ's synchronous handlers to finish
function bindGameListener(eventName, handler, { afterClient = false } = {}) {
    const callback = afterClient
        ? data => queueMicrotask(() => handler(data))
        : handler;

    new Listener(eventName, callback).bindListener();
}

// Only the player's own command should toggle this window
function handleChatMessage(message) {
    if (message.sender === selfName && message.message === "/ngm") {
        toggleWindow();
    }
}

// Check the host controls because the quiz has not started yet
function handleGameStart(data) {
    const selfPlayer = data.players.find(player => player.name === selfName);
    const teamSize = hostModal.$teamSize.slider("getValue");
    const scoreType = hostModal.$scoring.slider("getValue");
    if (selfPlayer?.inGame && teamSize > 1 && scoreType === quiz.SCORE_TYPE_IDS.LIVES) {
        initializeTeam(data.players);
    }
    else {
        clearGameState();
    }
}

// Restore counters when joining an ongoing team game with lives
function handleGameJoin(data) {
    if (data.quizState && data.settings.teamSize > 1 && data.settings.scoreType === quiz.SCORE_TYPE_IDS.LIVES) {
        initializeTeam(data.quizState.players);
    }
    else {
        clearGameState();
    }
}

// Round tracking only applies to team games using lives
function isTeamLivesGame() {
    return quiz.teamMode && hostModal.$scoring.slider("getValue") === quiz.SCORE_TYPE_IDS.LIVES;
}

// Start a new round and optionally submit the player's current count
function handleNextSong() {
    cancelSelfCountSubmission();
    if (quiz.isSpectator || !isTeamLivesGame()) return;
    teamAnswers = {};
    answerTimes = {};
    if (!autoSubmitOwnCount || !hasValidCounters()) return;
    selfCountTimeoutId = setTimeout(submitOwnCount, 100);
}

// Recheck the setting and counters when the delayed submission actually runs
function submitOwnCount() {
    selfCountTimeoutId = null;
    if (!autoSubmitOwnCount || !hasValidCounters()) return;
    const ownMember = teamMembers.find(member => member.playerId === quiz.ownGamePlayerId);
    socket.sendCommand({
        type: "quiz",
        command: "quiz answer",
        data: { answer: String(ownMember.guesses) }
    });
}

// Prevent a pending submission from surviving a round or team change
function cancelSelfCountSubmission() {
    clearTimeout(selfCountTimeoutId);
    selfCountTimeoutId = null;
}

// Keep teammates' latest answer text until the reveal
function handleTeamAnswer(data) {
    if (isTeamLivesGame()) {
        teamAnswers[data.gamePlayerId] = { id: data.gamePlayerId, text: data.answer };
    }
}

// Store reveal times in milliseconds using the game's answer groups
function recordAnswerTimes(groups) {
    for (const group of groups) {
        const milliseconds = Math.floor(group.answerTime * 1000);
        for (const playerId of group.gamePlayerIds) {
            answerTimes[playerId] = milliseconds;
        }
    }
}

// Snapshot answer times at the same point the client reveals answers
function attachAnswerTimes() {
    if (quiz.isSpectator || !isTeamLivesGame()) return;
    for (const answer of Object.values(teamAnswers)) {
        answer.speed = answerTimes[answer.id];
    }
}

// Apply automatic deductions before updating the round's summary
function handleAnswerResults(data) {
    if (quiz.isSpectator || !isTeamLivesGame()) return;
    const selfPlayer = data.players.find(player => player.gamePlayerId === quiz.ownGamePlayerId);
    if (!selfPlayer) return;
    if (autoTrackGuesses && hasValidCounters() && Object.keys(teamAnswers).length) {
        trackRoundAnswer(selfPlayer.correct, data.songInfo);
    }
    correctGuessCount = selfPlayer.correctGuesses;
    renderSummary();
}

// Rebuild the shared lookup when AMQ replaces its autocomplete list
function getAnimeAutocompleteIndex() {
    const source = autoCompleteController.list;
    const cached = autoCompleteController.userscriptAnimeIndex;
    if (cached?.source === source) return cached;

    const lowerNames = source.map(name => name.toLowerCase());
    const index = {
        source,
        lowerNames,
        lowerNameSet: new Set(lowerNames)
    };
    autoCompleteController.userscriptAnimeIndex = index;
    return index;
}

// Separate correct-answer deductions from optional half-point deductions
function trackRoundAnswer(correct, songInfo) {
    if (correct) {
        trackCorrectAnswer(songInfo);
        return;
    }
    const fastestAnswers = findFastestAnswers(getValidWrongAnswers());
    if (fastestAnswers.length !== 1) return;
    const teamIndex = teamMembers.findIndex(member => member.playerId === fastestAnswers[0].id);
    const member = teamMembers[teamIndex];
    if (!member.halfPoints) return;
    animateCountButton(teamIndex, "ngmAnimateWrong");
    deductGuess(member, 0.5);
}

// Charge a correct answer only when one teammate was unambiguously fastest
function trackCorrectAnswer(songInfo) {
    const correctAnimeNames = songInfo.altAnimeNames.concat(songInfo.altAnimeNamesAnswers)
        .map(name => name.toLowerCase());
    const correctAnswers = Object.values(teamAnswers)
        .filter(answer => correctAnimeNames.includes(answer.text.toLowerCase()));
    const fastestAnswers = findFastestAnswers(correctAnswers);
    if (fastestAnswers.length !== 1) {
        gameChat.systemMessage("NGM auto track: couldn't determine who answered");
        console.log({ correctAnimeNames, teamAnswers, correctAnswers, fastestAnswers });
        return;
    }
    const teamIndex = teamMembers.findIndex(member => member.playerId === fastestAnswers[0].id);
    animateCountButton(teamIndex, "ngmAnimateCorrect");
    deductGuess(teamMembers[teamIndex], 1);
}

// Normal validation falls back to nonempty text only if no known anime was entered
function getValidWrongAnswers() {
    const answers = Object.values(teamAnswers);
    if (answerValidationMode === "none") {
        return answers.filter(answer => answer.text.trim());
    }
    const { lowerNameSet } = getAnimeAutocompleteIndex();
    const validAnswers = answers.filter(answer => lowerNameSet.has(answer.text.toLowerCase()));
    if (answerValidationMode === "normal" && !validAnswers.length) {
        return answers.filter(answer => answer.text.trim());
    }
    return validAnswers;
}

// Keep ties explicit so automatic tracking never chooses a player arbitrarily
function findFastestAnswers(answers) {
    if (!answers.length) return [];
    const fastestTime = Math.min(...answers.map(answer => answer.speed));
    return answers.filter(answer => answer.speed === fastestTime);
}

// Reset the whole team when its regular or half-point cycle is exhausted
function deductGuess(member, amount) {
    const halfPointGame = teamMembers.some(teammate => teammate.halfPoints);
    if (!halfPointGame && getRemainingGuessCount() === 1) {
        resetTeamGuesses();
    }
    else {
        member.guesses -= amount;
        if (halfPointGame && teamMembers.every(teammate => teammate.guesses <= 0)) {
            resetTeamGuesses();
        }
    }
    renderGuessCounts();
    if (countChatMode !== "off") sendTeamCounts(countChatMode === "team");
}

// Capture the button so a later team rebuild cannot redirect the timeout
function animateCountButton(teamIndex, animationClass) {
    const $button = countButtons[teamIndex];
    $button.addClass(animationClass);
    setTimeout(() => $button.removeClass(animationClass), 2000);
}

// Keep manual and automatic count messages in the same teammate order and format
function sendTeamCounts(teamChat) {
    const separator = teamMembers.some(member => member.halfPoints) ? " " : "";
    const counts = teamMembers.map(member => member.guesses);
    sendChatMessage(counts.join(separator), teamChat);
}

// Keep chat hotkeys from sending messages outside an active team game or while typing
function canSendChatHotkey(event) {
    if (event.repeat || !quiz.inQuiz || quiz.isSpectator || !teamMembers.length) return false;
    return !event.target.isContentEditable && !event.target.closest?.("input, textarea, select");
}

// Use the same chat command for status signals and automatic counts
function sendChatMessage(text, teamChat) {
    socket.sendCommand({
        type: "lobby",
        command: "game chat message",
        data: { msg: String(text), teamMessage: Boolean(teamChat) }
    });
}

// Discard game-specific state without resetting the user's session controls
function clearGameState() {
    cancelSelfCountSubmission();
    teamMembers = [];
    countButtons = [];
    correctGuessCount = 0;
    teamAnswers = {};
    answerTimes = {};
    $("#ngmGuessContainer").empty().append(
        $("<div>", { id: "ngmNotInGame", text: "Not in team game with lives" })
    );
    $("#ngmCorrectAnswers, #ngmRemainingGuesses").text("");
}

// Keep teammates in the game's order so inputs and count messages stay aligned
function initializeTeam(players) {
    cancelSelfCountSubmission();
    teamAnswers = {};
    answerTimes = {};
    const selfPlayer = players.find(player => player.name === selfName);
    const teamPlayers = players.filter(player => player.teamNumber === selfPlayer.teamNumber);
    teamMembers = teamPlayers.map(player => ({
        playerId: player.gamePlayerId,
        initialGuesses: null,
        guesses: null,
        halfPoints: false
    }));
    correctGuessCount = selfPlayer.correctGuesses;
    countButtons = teamMembers.map((_, index) => $("<button>", {
        type: "button",
        class: "ngmButton ngmCount",
        "data-team-index": index
    }));
    $("#ngmGuessContainer").empty().append(countButtons);
    resetCounters();
}

// Manual clicks adjust one counter without sending a chat message
function adjustPlayerCount(teamIndex) {
    const member = teamMembers[teamIndex];
    if (member.guesses > 0) {
        member.guesses -= member.halfPoints ? 0.5 : 1;
    }
    else {
        member.guesses = member.initialGuesses;
    }
    renderGuessCounts();
}

// Validate both inputs before replacing any active counter values
function resetCounters() {
    if (!teamMembers.length) return;
    const teamSize = teamMembers.length;
    const countText = $("#ngmInitialGuessCountInput").val().trim();
    const halfText = $("#ngmHalfGuessInput").val().trim().toLowerCase();
    const counts = parseGuessCounts(countText, teamSize);
    const halfFlags = halfPointMode ? parseHalfPointFlags(halfText, teamSize) : Array(teamSize).fill(false);
    $("#ngmTitle").text(halfPointMode ? "NGM .5" : "NGM");
    if (!counts || !halfFlags) {
        showCounterError();
        return;
    }
    teamMembers.forEach((member, index) => {
        member.initialGuesses = counts[index];
        member.halfPoints = halfFlags[index];
    });
    resetTeamGuesses();
    renderGuessCounts();
    renderSummary();
}

// Restore each teammate's current count from their own starting value
function resetTeamGuesses() {
    for (const member of teamMembers) {
        member.guesses = member.initialGuesses;
    }
}

// Null starting values mark invalid settings without a separate validity flag
function hasValidCounters() {
    return teamMembers.length > 0 && teamMembers.every(member => member.initialGuesses !== null);
}

// Accept one digit for everyone or exactly one digit per teammate
function parseGuessCounts(text, teamSize) {
    if (!/^[0-9]+$/.test(text)) return null;
    let counts;
    if (text.length === 1) {
        counts = Array(teamSize).fill(Number(text));
    }
    else if (text.length === teamSize) {
        counts = text.split("").map(Number);
    }
    else {
        return null;
    }
    return counts.some(count => count > 0) ? counts : null;
}

// Empty half-point input enables everyone; otherwise require one h or - per teammate
function parseHalfPointFlags(text, teamSize) {
    if (!text) return Array(teamSize).fill(true);
    if (text.length !== teamSize || !/^[h-]+$/.test(text)) return null;
    return text.split("").map(flag => flag === "h");
}

// Invalid inputs disable manual and automatic deductions until the next reset
function showCounterError() {
    cancelSelfCountSubmission();
    for (const member of teamMembers) {
        member.initialGuesses = null;
        member.guesses = null;
        member.halfPoints = false;
    }
    renderGuessCounts();
    renderSummary();
}

// Derive the regular-mode remaining count from the game's cumulative score
function getRemainingGuessCount() {
    if (!hasValidCounters() || teamMembers.some(member => member.halfPoints)) return null;
    const totalGuesses = teamMembers.reduce((total, member) => total + member.initialGuesses, 0);
    return totalGuesses - (correctGuessCount % totalGuesses);
}

// Refresh existing count buttons without rebuilding their handlers or animation state
function renderGuessCounts() {
    teamMembers.forEach((member, index) => {
        const valid = member.guesses !== null;
        countButtons[index].prop("disabled", !valid).toggleClass("disabled", !valid)
            .text(valid ? member.guesses : "-");
    });
}

// Keep both summary labels consistent after resets and answer results
function renderSummary() {
    if (!teamMembers.length) {
        $("#ngmCorrectAnswers, #ngmRemainingGuesses").text("");
        return;
    }
    if (!hasValidCounters()) {
        $("#ngmCorrectAnswers").text("Invalid Settings");
        $("#ngmRemainingGuesses").text("");
        return;
    }
    const remainingGuessCount = getRemainingGuessCount();
    $("#ngmCorrectAnswers").text("Correct Answers: " + correctGuessCount);
    $("#ngmRemainingGuesses").text(remainingGuessCount ? "Remaining Guesses: " + remainingGuessCount : "");
}

// Create the counter window and its settings panel
function createWindow() {
    ngmWindow = new AMQWindow({
        id: "ngmWindow",
        title: "NGM",
        width: 190,
        height: 282,
        minWidth: 190,
        minHeight: 70,
        zIndex: 1060,
        resizable: true,
        draggable: true
    });
    ngmWindow.addPanel({ id: "ngmPanel", width: 1.0, height: "100%" });
    ngmWindow.window.find(".modal-header").html(/*html*/`
        <div class="ngmHeaderRow">
            <div id="ngmTitle">NGM</div>
            <div class="ngmHeaderActions">
                <button type="button" class="ngmHeaderButton" data-action="settings">
                    <i class="fa fa-cog" aria-hidden="true"></i>
                </button>
                <button type="button" class="ngmHeaderButton ngmCloseButton" data-action="close">
                    <i class="fa fa-times" aria-hidden="true"></i>
                </button>
            </div>
        </div>
        <div id="ngmCorrectAnswers"></div>
        <div id="ngmRemainingGuesses"></div>
    `);
    ngmWindow.panels[0].panel.append(/*html*/`
        <div id="ngmMainContainer">
            <div id="ngmGuessContainer">
                <div id="ngmNotInGame">Not in team game with lives</div>
            </div>
            <div class="ngmControlRow">
                <button type="button" class="ngmButton ngmStatus red" data-action="status" data-message="-">${minusSvg}</button>
                <button type="button" class="ngmButton ngmStatus yellow" data-action="status" data-message="~">${tildeSvg}</button>
                <button type="button" class="ngmButton ngmStatus green" data-action="status" data-message="+">${plusSvg}</button>
            </div>
            <div class="ngmControlRow">
                <button type="button" class="ngmButton white" id="ngmResetButton" data-action="reset">Reset</button>
                <input id="ngmInitialGuessCountInput" type="text" value="5">
            </div>
            <div class="ngmControlRow">
                <button type="button" class="ngmButton white ngmToggleButton" id="ngmHalfModeButton" data-action="half">Half</button>
                <input id="ngmHalfGuessInput" type="text">
                <button type="button" class="ngmButton blue ngmIconButton" id="ngmAnswerValidationButton" data-action="validation">
                    <i class="fa fa-check" aria-hidden="true"></i>
                </button>
            </div>
            <div class="ngmControlRow">
                <button type="button" class="ngmButton white ngmToggleButton" id="ngmAutoTrackButton" data-action="auto-track">Auto</button>
                <button type="button" class="ngmButton white ngmIconButton" id="ngmSelfCountButton" data-action="self-count">
                    <i class="fa fa-user" aria-hidden="true"></i>
                </button>
                <button type="button" class="ngmButton white ngmIconButton" id="ngmTeamCountButton" data-action="team-count">
                    <i class="fa fa-comment" aria-hidden="true"></i>
                </button>
            </div>
        </div>
        <div id="ngmSettingsContainer">
            <table id="ngmHotkeyTable">
                <thead><tr><th scope="col">Action</th><th scope="col">Keybind</th></tr></thead>
                <tbody></tbody>
            </table>
        </div>
    `);
    $("#ngmSettingsContainer").hide();
}

// Register one click handler for static controls and another for teammate counters
function bindWindowControls() {
    ngmWindow.window.on("click", "button[data-action]", event => {
        const button = event.currentTarget;
        switch (button.dataset.action) {
            case "close":
                closeWindow();
                return;
            case "settings":
                $("#ngmMainContainer, #ngmSettingsContainer").toggle();
                return;
            case "status":
                sendChatMessage(button.dataset.message, true);
                return;
            case "reset":
                if (quiz.inQuiz) resetCounters();
                else clearGameState();
                return;
            case "half":
                halfPointMode = !halfPointMode;
                break;
            case "validation":
                answerValidationMode = getNextMode(answerValidationMode, answerValidationModes);
                break;
            case "auto-track":
                autoTrackGuesses = !autoTrackGuesses;
                break;
            case "self-count":
                autoSubmitOwnCount = !autoSubmitOwnCount;
                if (!autoSubmitOwnCount) cancelSelfCountSubmission();
                break;
            case "team-count":
                countChatMode = getNextMode(countChatMode, countChatModes);
                break;
        }
        updateControlStates();
    });
    $("#ngmGuessContainer").on("click", ".ngmCount", event => {
        adjustPlayerCount(Number(event.currentTarget.dataset.teamIndex));
    });
}

// Cycle through a control's named modes in their displayed order
function getNextMode(currentMode, modes) {
    const currentIndex = modes.indexOf(currentMode);
    const nextIndex = (currentIndex + 1) % modes.length;
    return modes[nextIndex];
}

// Render control colors and availability from the session's current choices
function updateControlStates() {
    setButtonColor("#ngmHalfModeButton", halfPointMode ? "blue" : "white");
    setButtonColor("#ngmAutoTrackButton", autoTrackGuesses ? "blue" : "white");
    setButtonColor("#ngmSelfCountButton", autoSubmitOwnCount ? "blue" : "white");
    const validationColors = { none: "white", normal: "blue", strict: "purple" };
    const chatColors = { off: "white", team: "blue", public: "purple" };
    setButtonColor("#ngmAnswerValidationButton", validationColors[answerValidationMode]);
    setButtonColor("#ngmTeamCountButton", chatColors[countChatMode]);
    $("#ngmHalfGuessInput, #ngmAnswerValidationButton")
        .prop("disabled", !halfPointMode).toggleClass("disabled", !halfPointMode);
    $("#ngmSelfCountButton, #ngmTeamCountButton")
        .prop("disabled", !autoTrackGuesses).toggleClass("disabled", !autoTrackGuesses);
}

// Change only the mutually exclusive state colors
function setButtonColor(selector, color) {
    $(selector).removeClass("white blue purple").addClass(color);
}

// Share hover-only popover options while keeping each control's help text together
function setupPopovers() {
    const popovers = {
        ngmInitialGuessCountInput: {
            title: "Initial Guess Count",
            content: `
                <p>Use one digit to give everyone the same guess count.</p>
                <p>Use one digit per teammate to give different counts.</p>
                <p>Example: 5 or 5454</p>`
        },
        ngmHalfModeButton: {
            title: "Half Point Deductions",
            content: "Lose .5 points if you answer incorrectly"
        },
        ngmHalfGuessInput: {
            title: "",
            content: `
                <p>For each teammate, in order, type "h" or "-" to enable or disable half-point deductions.</p>
                <p>Example: h-h-</p><p>Leave blank to enable for everyone.</p>`
        },
        ngmAnswerValidationButton: {
            title: "Answer Validation",
            content: `
                <p>White: None<br>Deduct .5 for any nonempty answer.</p>
                <p>Blue: Normal<br>Use strict validation if any answer is valid; otherwise use none.</p>
                <p>Purple: Strict<br>Only deduct .5 for valid answers.</p>`
        },
        ngmAutoTrackButton: {
            title: "Auto Track",
            content: "Attempt to automatically update the team guess counter"
        },
        ngmSelfCountButton: {
            title: "Auto Throw Self Count",
            content: "When a song starts, send your current count to the answer box"
        },
        ngmTeamCountButton: {
            title: "Auto Send Team Count",
            content: `
                <p>On answer reveal, send the team guess count to chat.</p>
                <p>Blue: team chat<br>Purple: public chat</p>`
        }
    };
    for (const [id, options] of Object.entries(popovers)) {
        addHoverHelp($("#" + id), { container: "body", html: true, ...options });
    }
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

// Dismiss active hints before their container is hidden
function hideHoverHelp($container) {
    $container.find("[data-amq-hover-help-active]").each(function () {
        $(this).triggerHandler("mouseleave.popover");
    });
}

// Keep the quiz menu entry and its hover label in one place
function createQuizMenuButton() {
    const $button = $(`
        <button id="qpNGM" type="button" class="clickAble qpOption">
            <svg class="qpMenuItem" aria-hidden="true" viewBox="0 0 30 20" fill="currentColor">
                <rect x="4"  y="0" width="4"  height="12"/>
                <rect x="0"  y="4" width="12" height="4"/>
                <rect x="16" y="4" width="13" height="4"/>
                <path d="M9 17 Q13.5 12 18 16 T27 14" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>
            </svg>
            <span class="sr-only">New Game Mode UI</span>
        </button>
    `).on("click", toggleWindow);
    addHoverHelp($button, { content: "New Game Mode UI" });
    $("#qpOptionContainer > div").append($button);
}

// Reuse the same toggle for chat commands, the menu, and hotkeys
function toggleWindow() {
    ngmWindow.isVisible() ? closeWindow() : ngmWindow.open();
}

// Dismiss control hints when closing the window with a button or shortcut
function closeWindow() {
    hideHoverHelp(ngmWindow.window);
    ngmWindow.close();
}

// Register script information for the installed userscripts menu
function registerScriptInfo() {
    AMQ_addScriptData({
        name: "New Game Mode UI",
        author: "kempanator",
        version: GM_info.script.version,
        link: "https://github.com/kempanator/amq-scripts/raw/main/amqNewGameModeUI.user.js",
        description: "<p>Click the button in the options bar during quiz to open the new game mode user interface</p>"
    });
}

// Manage hotkey bindings, recording, and settings editor
class HotkeyController {
    static bindingTypes = { key: "string", ctrl: "boolean", alt: "boolean", shift: "boolean" };

    static normalizeKey(key) {
        const uppercase = key.toUpperCase();
        if ([...key].length === 1 && [...uppercase].length !== 1) return key;
        return uppercase;
    }

    // Match the status symbols by character on both the main keyboard and the numpad
    static usesShiftModifier(key) {
        return !["+", "~", "-"].includes(key);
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
        if (!HotkeyController.usesShiftModifier(binding.key)) binding.shift = false;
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

        // Run every matching action whose context allows it
        for (const [action, definition] of this.entries) {
            const binding = this.bindings[action];
            if (!binding.key || binding.key !== key) continue;
            if (binding.ctrl !== event.ctrlKey) continue;
            if (binding.alt !== event.altKey) continue;
            if (HotkeyController.usesShiftModifier(key) && binding.shift !== event.shiftKey) continue;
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

        this.commitBinding(this.recording.action, HotkeyController.normalizeBinding({
            key: event.key,
            ctrl: event.ctrlKey,
            alt: event.altKey,
            shift: event.shiftKey
        }));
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
    const settings = {};
    const savedSettings = readStorageObject("newGameModeUI");

    settings.hotKeys = savedSettings.hotKeys;
    return settings;
}

// Save settings
function saveSettings() {
    localStorage.setItem("newGameModeUI", JSON.stringify({
        hotKeys: hotkeyController.bindings
    }));
}

// Scope visual rules to this script and keep static layout out of HTML
function applyStyles() {
    const css = /*css*/ `
        #qpNGM {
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
        #qpNGM:hover {
            opacity: 0.7;
        }
        #qpNGM .qpMenuItem {
            margin-top: 0;
        }
        #qpNGM svg {
            width: 100%;
            height: 20px;
        }
        #ngmWindow .modal-header {
            height: 74px;
            padding: 0;
            line-height: normal;
        }
        #ngmWindow .ngmHeaderRow {
            display: flex;
            align-items: center;
            gap: 6px;
            height: 34px;
            padding: 0 12px 0 7px;
        }
        #ngmWindow .ngmHeaderActions {
            display: flex;
            align-items: center;
            gap: 6px;
            margin-left: auto;
        }
        #ngmWindow .ngmHeaderButton {
            padding: 0;
            border: 0;
            background: transparent;
            color: inherit;
            font-size: 22px;
            line-height: 1;
            cursor: pointer;
        }
        #ngmWindow .ngmCloseButton {
            font-size: 25px;
        }
        #ngmWindow .ngmHeaderButton:hover {
            opacity: 0.7;
        }
        #ngmTitle {
            font-size: 20px;
            font-weight: bold;
        }
        #ngmCorrectAnswers, #ngmRemainingGuesses {
            padding: 0 3px;
        }
        #ngmMainContainer {
            display: flex;
            flex-direction: column;
            gap: 6px;
            padding: 6px 5px;
        }
        #ngmGuessContainer,
        #ngmWindow .ngmControlRow {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 6px;
        }
        #ngmWindow .ngmButton {
            border: 1px solid transparent;
            border-radius: 4px;
            font-size: 14px;
            text-align: center;
            padding: 6px 0;
            margin: 0;
            font-family: inherit;
            line-height: 20px;
            flex-shrink: 0;
            display: inline-block;
            cursor: pointer;
            user-select: none;
        }
        #ngmWindow .ngmButton:hover {
            opacity: 0.8;
        }
        #ngmWindow .ngmCount,
        #ngmNotInGame {
            height: 34px;
        }
        #ngmWindow .ngmCount {
            background-color: #ffffff;
            border-color: #cccccc;
            color: #333333;
            width: 34px;
        }
        #ngmResetButton {
            width: 60px;
        }
        #ngmWindow .ngmToggleButton {
            width: 50px;
        }
        #ngmWindow .ngmIconButton {
            width: 34px;
        }
        #ngmWindow .ngmAnimateCorrect {
            animation: ngmColorAnimationBlue 2s ease-in;
        }
        #ngmWindow .ngmAnimateWrong {
            animation: ngmColorAnimationRed 2s ease-in;
        }
        @keyframes ngmColorAnimationBlue {
            from {
                background-color: #4497ea;
                border-color: #006ab7;
                color: #ffffff;
            }
            to {
                background-color: #ffffff;
                border-color: #cccccc;
                color: #000000;
            }
        }
        @keyframes ngmColorAnimationRed {
            from {
                background-color: #d9534f;
                border-color: #d43f3a;
                color: #ffffff;
            }
            to {
                background-color: #ffffff;
                border-color: #cccccc;
                color: #000000;
            }
        }
        #ngmWindow .ngmStatus {
            padding: 0;
            line-height: 0;
        }
        #ngmWindow .ngmStatus svg {
            width: 32px;
            height: 32px;
        }
        #ngmWindow .ngmButton.red {
            background-color: #d9534f;
            border-color: #d43f3a;
            color: #ffffff;
        }
        #ngmWindow .ngmButton.yellow {
            background-color: #f0ad4e;
            border-color: #eea236;
            color: #ffffff;
        }
        #ngmWindow .ngmButton.green {
            background-color: #5cb85c;
            border-color: #4cae4c;
            color: #ffffff;
        }
        #ngmWindow .ngmButton.white {
            background-color: #ffffff;
            border-color: #cccccc;
            color: #000000;
        }
        #ngmWindow .ngmButton.white i.fa {
            color: #333333;
        }
        #ngmWindow .ngmButton.blue {
            background-color: #4497ea;
            border-color: #006ab7;
            color: #ffffff;
        }
        #ngmWindow .ngmButton.purple {
            background-color: #9444EA;
            border-color: #6C00B7;
            color: #ffffff;
        }
        #ngmNotInGame {
            display: flex;
            align-items: center;
            justify-content: center;
            width: 100%;
        }
        #ngmInitialGuessCountInput, #ngmHalfGuessInput {
            background-color: #ffffff;
            color: black;
            width: 60px;
            margin: 0;
            font-size: 14px;
            line-height: 20px;
            border-radius: 4px;
            padding: 6px;
            border: 1px solid #cccccc;
        }
        #ngmHotkeyTable th {
            font-weight: bold;
            padding: 0 20px 5px 0;
        }
        #ngmHotkeyTable td {
            padding: 2px 20px 2px 0;
        }
        #ngmHotkeyTable button.hk-clear {
            margin-left: 6px;
            padding: 0;
            border: 0;
            background: transparent;
            box-shadow: none;
            color: inherit;
            cursor: pointer;
        }
        #ngmHotkeyTable button.hk-clear:hover {
            opacity: 0.7;
        }
        #ngmHotkeyTable button.hk-input {
            width: 200px;
            color: black;
            cursor: pointer;
            user-select: none;
        }
        #ngmHotkeyTable button.hk-input.unset {
            color: gray;
        }
    `;
    let style = document.getElementById("newGameModeUIStyle");
    if (style) {
        style.textContent = css.trim();
    }
    else {
        style = document.createElement("style");
        style.id = "newGameModeUIStyle";
        style.textContent = css.trim();
        document.head.appendChild(style);
    }
}

startScript();
