// ==UserScript==
// @name         AMQ Show All Song Links
// @namespace    https://github.com/kempanator
// @version      0.14
// @description  Show all song links in the song info container
// @author       kempanator
// @match        https://*.animemusicquiz.com/*
// @grant        none
// @require      https://github.com/joske2865/AMQ-Scripts/raw/master/common/amqScriptInfo.js
// @downloadURL  https://github.com/kempanator/amq-scripts/raw/main/amqShowAllSongLinks.user.js
// @updateURL    https://github.com/kempanator/amq-scripts/raw/main/amqShowAllSongLinks.user.js
// ==/UserScript==

"use strict";
if (typeof Listener === "undefined") return;

const LISTS = [
    { label: "ANI", name: "AniList", key: "aniListId", urlPrefix: "https://anilist.co/anime/", enabledByDefault: true },
    { label: "KIT", name: "Kitsu", key: "kitsuId", urlPrefix: "https://kitsu.io/anime/", enabledByDefault: true },
    { label: "MAL", name: "MAL", key: "malId", urlPrefix: "https://myanimelist.net/anime/", enabledByDefault: true },
    { label: "ANN", name: "ANN", key: "annId", urlPrefix: "https://www.animenewsnetwork.com/encyclopedia/anime.php?id=", enabledByDefault: true },
    { label: "OSH", name: "Oshi", key: "oshiUrl", urlPrefix: "", enabledByDefault: false },
];
const SONG_LINKS = [
    { label: "720", key: "720" },
    { label: "480", key: "480" },
    { label: "MP3", key: "0" },
];
let $qpSongInfoLinkRow;
let enabledAnimeLinks;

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

// Restore preferences and connect the quiz and AMQdle song info
function setup() {
    enabledAnimeLinks = loadSettings();
    $qpSongInfoLinkRow = $("#qpSongInfoLinkRow");
    createGraphicsSettings();
    bindSettingsControls();
    updateSettingsControls();
    bindGameListener("answer results", updateSongLinks, { afterClient: true });
    bindAmqdleSongInfo();

    applyStyles();
    AMQ_addScriptData({
        name: "Show All Song Links",
        author: "kempanator",
        version: GM_info.script.version,
        link: "https://github.com/kempanator/amq-scripts/raw/main/amqShowAllSongLinks.user.js",
        description: `
            <p>Show all available links in the quiz and AMQdle song info</p>
            <p>Choose anime links in Settings → Graphics → Show All Song Links</p>
        `
    });
}

// Add a collapsed Graphics section with one checkbox per anime site
function createGraphicsSettings() {
    const $content = createGraphicsSettingsSection("sasl", "Show All Song Links");
    const $options = $("<div>", { class: "amqScriptGraphicsOptions" }).appendTo($content);
    for (const site of LISTS) {
        const id = "sasl" + site.label + "Checkbox";
        $options.append(/*html*/`
            <div class="amqScriptGraphicsOption">
                <div class="customCheckbox">
                    <input type="checkbox" id="${id}" data-setting="${site.key}">
                    <label for="${id}"><i class="fa fa-check" aria-hidden="true"></i></label>
                </div>
                <label for="${id}">${site.name}</label>
            </div>
        `);
    }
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

// Save link visibility changes and update the current result
function bindSettingsControls() {
    $("#saslSettings").on("change", "input[data-setting]", function () {
        const site = this.dataset.setting;
        if (this.checked) enabledAnimeLinks.add(site);
        else enabledAnimeLinks.delete(site);
        saveSettings();
        updateAnimeLinkVisibility();
    });
}

// Reflect the current anime link preferences in their controls
function updateSettingsControls() {
    $("#saslSettings input[data-setting]").each(function () {
        this.checked = enabledAnimeLinks.has(this.dataset.setting);
    });
}

// Restore the enabled sites, using defaults when no valid list is stored
function loadSettings() {
    let savedLinks;
    try {
        savedLinks = JSON.parse(localStorage.getItem("showAllSongLinks"));
    }
    catch {
        savedLinks = null;
    }
    if (!Array.isArray(savedLinks)) {
        return new Set(LISTS.filter(site => site.enabledByDefault).map(site => site.key));
    }
    return new Set(savedLinks.filter(key => LISTS.some(site => site.key === key)));
}

// Save the selected anime sites for the next session
function saveSettings() {
    localStorage.setItem("showAllSongLinks", JSON.stringify([...enabledAnimeLinks]));
}

// Replace the native link group after AMQ reveals the song
function updateSongLinks(data) {
    const $links = $("<b>").append(buildAnimeLinks(data.songInfo?.siteIds));
    for (const item of SONG_LINKS) {
        const target = getSongMediaTarget(data.songInfo?.videoTargetMap, item.key);
        $links.append(buildLink(resolveSongMediaUrl(target), item.label));
    }
    $qpSongInfoLinkRow.find("b").remove();
    $qpSongInfoLinkRow.prepend($links);
}

// Refresh the site links whenever AMQdle displays song info and keep its native video link
function bindAmqdleSongInfo() {
    const infoContainer = amqdleGame.videoController.infoContainer;
    const $links = infoContainer.$videoLink.parent();
    $links.contents().filter((_, node) => node.nodeType === Node.TEXT_NODE).remove();
    infoContainer.$animeLink.hide();

    const originalUpdateInfo = infoContainer.updateInfo;
    infoContainer.updateInfo = function (songInfo) {
        originalUpdateInfo.call(this, songInfo);
        $links.children(".saslAnimeLinks").remove();
        $links.prepend(buildAnimeLinks(songInfo.siteIds));
    };
}

// Build the same set of configured anime links for either song info display
function buildAnimeLinks(siteIds) {
    const $animeLinks = $("<span>", { class: "saslAnimeLinks" });
    for (const site of LISTS) {
        const url = getAnimeLinkUrl(siteIds, site);
        $animeLinks.append(buildLink(url, site.label).attr("data-site", site.key));
    }
    $animeLinks.append("<br>");
    updateAnimeLinkVisibility($animeLinks);
    return $animeLinks;
}

// Apply preferences to both displays and hide the extra line when every site is off
function updateAnimeLinkVisibility($animeLinks = $(".saslAnimeLinks")) {
    $animeLinks.children("a").each(function () {
        $(this).toggle(enabledAnimeLinks.has(this.dataset.site));
    });
    $animeLinks.toggle(enabledAnimeLinks.size > 0);
}

// Bind a game event, optionally waiting for AMQ's synchronous handlers to finish
function bindGameListener(eventName, handler, { afterClient = false } = {}) {
    const callback = afterClient
        ? data => queueMicrotask(() => handler(data))
        : handler;

    new Listener(eventName, callback).bindListener();
}

// Resolve a site ID or use the full AnimeOshi URL supplied by AMQ
function getAnimeLinkUrl(siteIds, site) {
    const value = siteIds?.[site.key];
    if (!value) return "";
    if (site.urlPrefix) return site.urlPrefix + value;
    return typeof value === "string" && /^https?:\/\//i.test(value) ? value : "";
}

// Prefer Catbox and use Openings.moe when that quality is missing
function getSongMediaTarget(videoTargetMap, quality) {
    for (const host of ["catbox", "openingsmoe"]) {
        const target = videoTargetMap?.[host]?.[quality];
        if (typeof target === "string" && target.trim()) {
            return target.trim();
        }
    }
    return null;
}

// Resolve AMQ filenames through the game's video resolver
function resolveSongMediaUrl(target) {
    if (!target) return "";
    if (/^https?:\/\//i.test(target)) return target;
    return videoResolver.formatUrl(target);
}

// build link element in song info box
function buildLink(url, text) {
    return $("<a>", { href: url, target: "_blank", rel: "noreferrer", text: text }).toggleClass("disabled", !url);
}

// apply styles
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
        #qpSongInfoLinkRow b a,
        .apVideoResultInfoLinkRow b a {
            margin: 0 3px;
        }
        .apVideoResultInfoLinkRow > b {
            display: block;
            padding: 0 24px;
        }
        .apVideoResultInfoLinkRow .saslAnimeLinks > a {
            display: inline-block;
        }
        #qpExtraSongInfo {
            z-index: 1;
        }
    `;
    let style = document.getElementById("showAllSongLinksStyle");
    if (style) {
        style.textContent = css.trim();
    }
    else {
        style = document.createElement("style");
        style.id = "showAllSongLinksStyle";
        style.textContent = css.trim();
        document.head.appendChild(style);
    }
}

startScript();
