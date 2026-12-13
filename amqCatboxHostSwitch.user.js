// ==UserScript==
// @name         AMQ Catbox Host Switch
// @namespace    https://github.com/kempanator
// @version      0.22
// @description  Pin a Catbox host in AMQ's Video Host Connections panel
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

const hostNames = ["", "EU", "NA1", "NA2"];
let pinnedHost;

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
    pinnedHost = loadHost();
    installHostOverride();
    addHostControls();
    updateControls();
    if (pinnedHost) videoResolver.updateActiveHost();

    applyStyles();
    AMQ_addScriptData({
        name: "Catbox Host Switch",
        author: "kempanator",
        version: GM_info.script.version,
        link: "https://github.com/kempanator/amq-scripts/raw/main/amqCatboxHostSwitch.user.js",
        description: "<p>Pin a Catbox host in AMQ's Video Host Connections panel</p>"
    });
}

// Use automatic selection when the saved host is missing or invalid
function loadHost() {
    try {
        const host = JSON.parse(localStorage.getItem("catboxHostSwitch"))?.catboxHost;
        return Number.isInteger(host) && videoResolver.hostOrder.includes(hostNames[host]) ? hostNames[host] : "";
    }
    catch {
        return "";
    }
}

// Keep AMQ's normal host updates, including the footer indicator and connection tests
function installHostOverride() {
    const checkHostPassedCheck = videoResolver.checkHostPassedCheck;
    videoResolver.checkHostPassedCheck = function (host) {
        return pinnedHost ? host === pinnedHost : checkHostPassedCheck.call(this, host);
    };

    // Fully qualified quiz URLs bypass AMQ's selected endpoint
    const getNextVideoId = MoeVideoPlayer.prototype.getNextVideoId;
    MoeVideoPlayer.prototype.getNextVideoId = function () {
        const url = getNextVideoId.apply(this, arguments);
        if (!pinnedHost || this.host !== "catbox") return url;
        return url.replace(/^https:\/\/[\w-]+\.animemusicquiz\.com\//i, videoResolver.targetEndpoint);
    };
}

// Place pins beside the native rows so their click and hover handlers stay separate
function addHostControls() {
    for (const host of videoResolver.hostOrder) {
        const row = videoConnectionStatus.hostStatusRows[host];
        $(`<button type="button" class="chsPin"><i class="fa fa-thumb-tack" aria-hidden="true"></i></button>`)
            .val(host)
            .on("click", () => selectHost(host === pinnedHost ? "" : host))
            .insertAfter(row.$body);
    }
    $(`<button type="button" id="chsAutomatic"><i class="fa fa-fw" aria-hidden="true"></i> Automatic</button>`)
        .on("click", () => selectHost(""))
        .appendTo("#loadBalanceStatusMainContainer");
}

// Change the active host immediately and remember the choice for next time
function selectHost(host) {
    pinnedHost = host;
    videoResolver.updateActiveHost();
    updateControls();
    localStorage.setItem("catboxHostSwitch", JSON.stringify({ catboxHost: hostNames.indexOf(host) }));
}

// Highlight the current mode and explain how to release an active pin
function updateControls() {
    $(".chsPin").each(function () {
        const selected = this.value === pinnedHost;
        this.classList.toggle("chsSelected", selected);
        this.title = (selected ? "Unpin " : "Pin ") + this.value;
    });
    $("#chsAutomatic").toggleClass("chsSelected", !pinnedHost)
        .find("i").toggleClass("fa-check-square-o", !pinnedHost).toggleClass("fa-square-o", !!pinnedHost);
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
