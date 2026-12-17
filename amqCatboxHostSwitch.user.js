// ==UserScript==
// @name         AMQ Catbox Host Switch
// @namespace    https://github.com/kempanator
// @version      0.23
// @description  Pin a host location in AMQ's Video Host Connections panel
// @author       kempanator
// @match        https://*.animemusicquiz.com/*
// @grant        none
// @require      https://github.com/joske2865/AMQ-Scripts/raw/master/common/amqScriptInfo.js
// @downloadURL  https://github.com/kempanator/amq-scripts/raw/main/amqCatboxHostSwitch.user.js
// @updateURL    https://github.com/kempanator/amq-scripts/raw/main/amqCatboxHostSwitch.user.js
// ==/UserScript==

/*
Features:
 - Hover over the video host indicator in the bottom bar
 - Click a pin to use that host for playback
 - Selection is saved to local storage
*/

"use strict";
if (typeof Listener === "undefined") return;

const hostLocations = {
    EU: "Europe",
    NA1: "North America West",
    NA2: "North America East"
};
let videoHost;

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

// Setup
function setup() {
    loadSettings();
    installHostOverride();
    addHostControls();
    updateControls();
    if (videoHost) videoResolver.updateActiveHost();

    applyStyles();
    AMQ_addScriptData({
        name: "Catbox Host Switch",
        author: "kempanator",
        version: GM_info.script.version,
        link: "https://github.com/kempanator/amq-scripts/raw/main/amqCatboxHostSwitch.user.js",
        description: "<p>Pin a Catbox host in AMQ's Video Host Connections panel</p>"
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

// Restore the pinned host, using automatic selection when it is missing or invalid
function loadSettings() {
    const savedSettings = readStorageObject("catboxHostSwitch");
    const host = savedSettings.videoHost;
    videoHost = typeof host === "string" && videoResolver.hostOrder.includes(host) ? host : "";
}

// Save the pinned host for the next session
function saveSettings() {
    localStorage.setItem("catboxHostSwitch", JSON.stringify({
        videoHost
    }));
}

// Keep AMQ's normal host updates, including the footer indicator and connection tests
function installHostOverride() {
    const checkHostPassedCheck = videoResolver.checkHostPassedCheck;
    videoResolver.checkHostPassedCheck = function (host) {
        return videoHost ? host === videoHost : checkHostPassedCheck.call(this, host);
    };

    // Fully qualified quiz URLs bypass AMQ's selected endpoint
    const getNextVideoId = MoeVideoPlayer.prototype.getNextVideoId;
    MoeVideoPlayer.prototype.getNextVideoId = function () {
        const url = getNextVideoId.apply(this, arguments);
        if (!videoHost || this.host !== "catbox") return url;
        return url.replace(/^https:\/\/[\w-]+\.animemusicquiz\.com\//i, videoResolver.targetEndpoint);
    };
}

// Place pins beside the native rows so their click and hover handlers stay separate
function addHostControls() {
    for (const host of videoResolver.hostOrder) {
        const row = videoConnectionStatus.hostStatusRows[host];
        $(`<button type="button" class="chsPin"><i class="fa fa-thumb-tack" aria-hidden="true"></i></button>`)
            .val(host)
            .on("click", () => selectHost(host === videoHost ? "" : host))
            .insertAfter(row.$body);
    }
    $(`<button type="button" id="chsAutomatic"><i class="fa fa-fw" aria-hidden="true"></i> Automatic</button>`)
        .on("click", () => selectHost(""))
        .appendTo("#loadBalanceStatusMainContainer");
}

// Change the active host immediately and remember the choice for next time
function selectHost(host) {
    videoHost = host;
    videoResolver.updateActiveHost();
    updateControls();
    saveSettings();
}

// Highlight the current mode and include the region in each pin tooltip
function updateControls() {
    $(".chsPin").each(function () {
        const host = this.value;
        const selected = host === videoHost;
        const label = Object.hasOwn(hostLocations, host) ? `${host} - ${hostLocations[host]}` : host;
        this.classList.toggle("chsSelected", selected);
        this.title = (selected ? "Unpin " : "Pin ") + label;
    });
    $("#chsAutomatic").toggleClass("chsSelected", !videoHost)
        .find("i").toggleClass("fa-check-square-o", !videoHost).toggleClass("fa-square-o", !!videoHost);
}

// Apply the host panel styles without adding duplicate style elements
function applyStyles() {
    const css = /*css*/ `
        #loadBalanceStatusMainContainer {
            height: auto;
            min-width: 180px;
            padding: 6px 8px;
            /* Center above the skewed 45px footer icon */
            left: calc(50% - 16px);
            top: auto;
            bottom: 100%;
            transform-origin: bottom center;
            transform: translateX(-50%) skewX(35.5deg);
        }
        #loadBalanceStatusMainRowContainer {
            display: grid;
            grid-template-columns: 1fr 28px;
            row-gap: 4px;
            margin: 6px 0;
        }
        .chsPin, #chsAutomatic {
            background: transparent;
            border: 0;
            color: inherit;
            opacity: .65;
        }
        .chsPin {
            font-size: 16px;
        }
        #chsAutomatic {
            width: 100%;
            border-top: 1px solid rgba(255,255,255,.2);
            padding-top: 5px;
        }
        .chsPin:hover, #chsAutomatic:hover, .chsPin.chsSelected, #chsAutomatic.chsSelected {
            opacity: 1;
        }
        .chsPin.chsSelected, #chsAutomatic.chsSelected {
            color: var(--accentColorContrast, #4497ea);
        }
    `;
    let style = document.getElementById("catboxHostSwitchStyle");
    if (!style) {
        style = document.createElement("style");
        style.id = "catboxHostSwitchStyle";
        document.head.appendChild(style);
    }
    style.textContent = css.trim();
}

startScript();
