// ==UserScript==
// @name         AMQ Play Button Shortcuts
// @namespace    https://github.com/kempanator
// @version      0.11
// @description  Choose which game mode shortcuts appear on the play button
// @author       kempanator
// @match        https://*.animemusicquiz.com/*
// @grant        none
// @require      https://github.com/joske2865/AMQ-Scripts/raw/master/common/amqScriptInfo.js
// @downloadURL  https://github.com/kempanator/amq-scripts/raw/main/amqPlayButtonShortcuts.user.js
// @updateURL    https://github.com/kempanator/amq-scripts/raw/main/amqPlayButtonShortcuts.user.js
// ==/UserScript==

"use strict";
if (typeof Listener === "undefined") return;

const SHORTCUTS = [
    { key: "solo", label: "Solo", enabledByDefault: true, open: () => hostModal.displayHostSolo() },
    { key: "multiplayer", label: "Multiplayer", enabledByDefault: true, open: () => viewChanger.changeView("roomBrowser") },
    { key: "community", label: "Community", enabledByDefault: false, open: () => customQuizBrowser.show() },
    { key: "jam", label: "Jam", enabledByDefault: false, open: () => roomBrowser.fireJoinJamGame() },
    { key: "nexus", label: "Nexus", enabledByDefault: true, open: () => viewChanger.changeView("nexus") },
    { key: "amqdle", label: "AMQdle", enabledByDefault: false, open: () => $("#amqdleModal").modal("show") }
];
let settings;

// Initialize once AMQ finishes loading
function startScript() {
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

// Restore shortcut preferences and build the settings and Play controls
function setup() {
    settings = loadSettings();
    createGraphicsSettings();
    bindSettingsControls();
    updateSettingsControls();
    createPlayButton();
    updateShortcutButtons();
    applyStyles();
    window.addEventListener("amq:elodie-style-changed", applyStyles);
    AMQ_addScriptData({
        name: "Play Button Shortcuts",
        author: "kempanator",
        version: GM_info.script.version,
        link: "https://github.com/kempanator/amq-scripts/raw/main/amqPlayButtonShortcuts.user.js",
        description: `<p>Choose visible shortcuts in Settings → Graphics → Play Button Shortcuts</p>`
    });
}

// Build the shortcut checkboxes and the separate AMQdle menu option
function createGraphicsSettings() {
    const $content = createGraphicsSettingsSection("pbs", "Play Button Shortcuts");
    const $options = $("<div>", { class: "amqScriptGraphicsOptions" }).appendTo($content);
    for (const shortcut of SHORTCUTS) {
        const id = "pbs" + shortcut.label + "Checkbox";
        $options.append(/*html*/`
            <div class="amqScriptGraphicsOption">
                <div class="customCheckbox">
                    <input type="checkbox" id="${id}" data-setting="${shortcut.key}">
                    <label for="${id}"><i class="fa fa-check" aria-hidden="true"></i></label>
                </div>
                <label for="${id}">${shortcut.label}</label>
            </div>
        `);
    }
    $content.append(/*html*/`
        <div class="amqScriptGraphicsOption pbsMenuButtonOption">
            <div class="customCheckbox">
                <input type="checkbox" id="pbsShowAMQdleMenuButtonCheckbox">
                <label for="pbsShowAMQdleMenuButtonCheckbox"><i class="fa fa-check" aria-hidden="true"></i></label>
            </div>
            <label for="pbsShowAMQdleMenuButtonCheckbox">Show AMQdle menu button</label>
        </div>
    `);
}

// Mount a collapsed Graphics section and return its content container
function createGraphicsSettingsSection(prefix, title) {
    const $section = $(/*html*/`
        <div class="row amqScriptGraphicsSection ${prefix}GraphicsSettings">
            <div id="${prefix}Settings" class="col-xs-12">
                <h3 id="${prefix}SettingsTitle" class="amqScriptGraphicsTitle clickAble">
                    ${title} <i class="fa fa-fw fa-caret-right" aria-hidden="true"></i>
                </h3>
                <div id="${prefix}SettingsContent" class="amqScriptGraphicsContent"></div>
            </div>
        </div>
    `);
    const $content = $section.find(".amqScriptGraphicsContent").hide();
    $section.find(".amqScriptGraphicsTitle").on("click", event => {
        $(event.currentTarget).children("i").toggleClass("fa-caret-down fa-caret-right");
        $content.stop(true, true).slideToggle(150);
    });
    $("#settingsGraphicContainer").append($section);
    return $content;
}

// Apply and save visibility preferences for the shortcuts and native menu button
function bindSettingsControls() {
    $("#pbsSettings").on("change", "input[data-setting]", function () {
        const shortcut = this.dataset.setting;
        if (this.checked) settings.enabledShortcuts.add(shortcut);
        else settings.enabledShortcuts.delete(shortcut);
        saveSettings();
        updateShortcutButtons();
    });

    const $amqdleMenuButton = $("#mpAMQdleButton");
    $amqdleMenuButton.toggle(settings.showAmqdleMenuButton);
    $("#pbsShowAMQdleMenuButtonCheckbox").prop("checked", settings.showAmqdleMenuButton).on("change", function () {
        settings.showAmqdleMenuButton = this.checked;
        $amqdleMenuButton.toggle(settings.showAmqdleMenuButton);
        saveSettings();
    });
}

// Reflect the current shortcut preferences in their controls
function updateSettingsControls() {
    $("#pbsSettings input[data-setting]").each(function () {
        this.checked = settings.enabledShortcuts.has(this.dataset.setting);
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

// Restore both preferences from one settings object
function loadSettings() {
    const savedSettings = readStorageObject("playButtonShortcuts");
    const savedShortcuts = savedSettings.enabledShortcuts;
    const shortcuts = Array.isArray(savedShortcuts)
        ? SHORTCUTS.filter(shortcut => savedShortcuts.includes(shortcut.key))
        : SHORTCUTS.filter(shortcut => shortcut.enabledByDefault);
    return {
        enabledShortcuts: new Set(shortcuts.map(shortcut => shortcut.key)),
        showAmqdleMenuButton: savedSettings.showAmqdleMenuButton !== false
    };
}

// Save the shortcut selection and native button visibility together
function saveSettings() {
    localStorage.setItem("playButtonShortcuts", JSON.stringify({
        enabledShortcuts: [...settings.enabledShortcuts],
        showAmqdleMenuButton: settings.showAmqdleMenuButton
    }));
}

// Keep Play connected to AMQ's mode selector and build each shortcut once
function createPlayButton() {
    const $playButton = $("#mpPlayButton");
    const $play = $("<button>", {
        type: "button",
        id: "mpPlayButtonPlay",
        "data-toggle": "modal",
        "data-target": "#gameModeSelector",
        "data-i18n": "common.ui.play",
        text: $playButton.children("h1").text()
    });
    const $shortcuts = $("<div>", { id: "pbsShortcuts" });
    for (const shortcut of SHORTCUTS) {
        const $button = $("<button>", {
            type: "button",
            class: "clickAble gameModeShortcut",
            "data-mode": shortcut.key,
            text: shortcut.label
        });
        $button[0].onclick = shortcut.open;
        $shortcuts.append($button);
    }
    $playButton.removeAttr("data-toggle data-target").empty().append($play, $shortcuts);
}

// Fit the shortcut row to the selected modes while keeping Play available on its own
function updateShortcutButtons() {
    const $shortcuts = $("#pbsShortcuts");
    $shortcuts.children(".gameModeShortcut").each(function () {
        $(this).toggle(settings.enabledShortcuts.has(this.dataset.mode));
    });
    const count = settings.enabledShortcuts.size;
    $shortcuts.toggle(count > 0).toggleClass("pbsCompact", count > 3);
    $("#mpPlayButton").toggleClass("pbsHasShortcuts", count > 0);
}

// Apply styles
function applyStyles() {
    const css = /*css*/ `
        #settingsGraphicContainer .amqScriptGraphicsSection {
            padding-top: 10px;
        }
        #settingsGraphicContainer .amqScriptGraphicsTitle {
            margin: 0;
            padding: 0;
            font-size: 16px;
            font-weight: bold;
            text-align: center;
            cursor: pointer;
        }
        #settingsGraphicContainer .amqScriptGraphicsContent {
            margin: 0;
            padding: 5px 0 0;
        }
        .amqScriptGraphicsOptions {
            display: flex;
            flex-wrap: wrap;
            gap: 8px 16px;
        }
        .amqScriptGraphicsOption {
            display: flex;
            align-items: center;
            gap: 6px;
        }
        .amqScriptGraphicsOption > label {
            margin: 0;
            font-weight: normal;
            cursor: pointer;
        }
        #pbsSettings .pbsMenuButtonOption {
            margin-top: 8px;
        }
        #mpPlayButton.pbsHasShortcuts {
            height: auto;
            min-height: 120px;
        }
        #mpPlayButtonPlay,
        #mpPlayButton .gameModeShortcut {
            border: 0;
            background: none;
            color: inherit;
        }
        #mpPlayButtonPlay {
            display: block;
            width: 100%;
            min-height: 70px;
            padding: 0;
            font-size: 50px;
        }
        #pbsShortcuts {
            display: flex;
            flex-wrap: wrap;
            justify-content: center;
            padding: 0 5px 8px;
        }
        #mpPlayButton .gameModeShortcut {
            flex: 1 0 auto;
            font-size: 25px;
            text-align: center;
            padding: 6px 4px 0;
        }
        #pbsShortcuts.pbsCompact .gameModeShortcut {
            font-size: 18px;
        }
        #mpPlayButtonPlay:hover,
        #mpPlayButtonPlay:focus-visible,
        #mpPlayButton .gameModeShortcut:hover,
        #mpPlayButton .gameModeShortcut:focus-visible {
            color: var(--accentColor, #4497EA);
        }
    `;
    let style = document.getElementById("playButtonShortcutsStyle");
    if (style) {
        style.textContent = css.trim();
    }
    else {
        style = document.createElement("style");
        style.id = "playButtonShortcutsStyle";
        style.textContent = css.trim();
        document.head.appendChild(style);
    }
}

startScript();
