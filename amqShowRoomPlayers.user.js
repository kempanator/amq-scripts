// ==UserScript==
// @name         AMQ Show Room Players
// @namespace    https://github.com/kempanator
// @version      0.38
// @description  Adds extra functionality to room tiles
// @author       kempanator
// @match        https://*.animemusicquiz.com/*
// @grant        none
// @require      https://github.com/joske2865/AMQ-Scripts/raw/master/common/amqScriptInfo.js
// @downloadURL  https://github.com/kempanator/amq-scripts/raw/main/amqShowRoomPlayers.user.js
// @updateURL    https://github.com/kempanator/amq-scripts/raw/main/amqShowRoomPlayers.user.js
// ==/UserScript==

/*
New room tile features:
1. Friend, blocked, self, and custom colors on the player list
2. Player/spectator counts in list headers
3. Click host name to open profile
4. Invisible friends are no longer hidden
5. Bug fix for friends list and host avatar not getting updated
*/

"use strict";
if (typeof Listener === "undefined") return;

let showPlayerColors;
let showCustomColors;
let showPlayerLevels;
let playerListOrder;
let playerListMaxHeight;
let customColorGroupIndex = new Map();

// Initialize once AMQ finishes loading
function startScript() {
    initializeState();
    installHooks();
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
    showPlayerColors = settings.showPlayerColors;
    showCustomColors = settings.showCustomColors;
    showPlayerLevels = settings.showPlayerLevels;
    playerListOrder = settings.playerListOrder;
    playerListMaxHeight = settings.playerListMaxHeight;
}

// Install game method overrides before AMQ's initial rendering
function installHooks() {
    // Override updateFriends function to also show invisible friends
    RoomTile.prototype.updateFriends = function () {
        this._friendsInGameMap = Object.create(null);
        for (const player of this._friendNames) {
            if (socialTab.isFriend(player)) {
                this._friendsInGameMap[player] = true;
            }
        }
        this.updateFriendInfo();
    };
    // Override player list build for count headers, custom ordering, colors, and optional levels
    RoomTile.prototype.buildPlayerList = function (list, $container) {
        const $header = $container.prev(".rbrPlayerListHeader");
        const isSpectators = $container.is(this.$spectatorList);
        if (list.length === 0) {
            $header.addClass("hidden").css("margin-top", "");
        }
        else {
            const labelKey = isSpectators
                ? "room_browser.room_tile.player_list.spectators"
                : "room_browser.room_tile.player_list.players";
            let label = localizationHandler.translate(labelKey);
            if (list.length === 1) {
                label = label.replace(/s$/, "");
            }
            $header
                .removeClass("hidden")
                .removeAttr("data-i18n")
                .css("margin-top", isSpectators && this.allPlayers.players.length > 0 ? "5px" : "")
                .text(`${list.length} ${label}`);
        }

        getOrderedRoomPlayers(list).forEach(({ name, level }) => {
            const $entry = $(format(this.PLAYER_ROW_TEMPLATE, name, level));
            applyPlayerColors($entry, name);

            $entry.click(() => {
                this.$playerListContainer.addClass("open");
                playerProfileController.loadProfile(
                    name,
                    $entry,
                    {},
                    () => { this.$playerListContainer.removeClass("open") },
                    false,
                    true,
                );
            });

            $container.append($entry);
        });
    };
    // Add click event to host name to open player profile
    RoomTile.prototype.clickHostName = function (host) {
        this.$tile.find(".rbrHost")
            .css("cursor", "pointer")
            .off("click.srp")
            .on("click.srp", () => {
                playerProfileController.loadProfile(host, $(`#rbRoom-${this.id}`), {}, () => { }, false, true);
            });
    };
    // Update the room tile avatar when a new host is promoted
    RoomTile.prototype.updateAvatar = function (avatarInfo) {
        if (!avatarInfo?.avatar) return;
        this.avatarDisplayHandler.cancel();

        const sizeMod = avatarInfo.avatar.sizeModifier;
        this.avatarDisplayHandler.setSizeMod(sizeMod);
        const bgUrl = cdnFormater.newAvatarBackgroundSrc(avatarInfo.background.backgroundHori, cdnFormater.BACKGROUND_ROOM_BROWSER_SIZE);
        const onLoadCb = () => {
            this.$tile
                .find(".rbrRoomImageContainer")
                .css("background-image", `url("${bgUrl}")`);
        };

        if (avatarInfo.avatar.animated) {
            this.avatarDisplayHandler.displayAvatarAnimated(
                cdnFormater.newAnimatedAvatarJsonSrc(avatarInfo.avatar.avatarName, avatarInfo.avatar.outfitName),
                cdnFormater.newAnimatedAvatarAtlasSrc(avatarInfo.avatar.avatarName, avatarInfo.avatar.outfitName),
                false,
                { $lazyLoadContainer: $("#rbRoomHider"), $lazyOffsetParent: this.$tile },
                onLoadCb,
                avatarInfo.avatar.optionActive
            );
        }
        else {
            this.avatarDisplayHandler.displayAvatarImage(
                cdnFormater.newAvatarSrc(
                    avatarInfo.avatar.avatarName,
                    avatarInfo.avatar.outfitName,
                    avatarInfo.avatar.optionName,
                    avatarInfo.avatar.optionActive,
                    avatarInfo.avatar.colorName,
                    cdnFormater.AVATAR_POSE_IDS.BASE
                ),
                cdnFormater.newAvatarSrcSet(
                    avatarInfo.avatar.avatarName,
                    avatarInfo.avatar.outfitName,
                    avatarInfo.avatar.optionName,
                    avatarInfo.avatar.optionActive,
                    avatarInfo.avatar.colorName,
                    cdnFormater.AVATAR_POSE_IDS.BASE
                ),
                {
                    triggerLoad: true,
                    defaultSize: this.AVATAR_SIZE_MOD_SIZES[sizeMod],
                    onloadCallback: onLoadCb,
                    $lazyLoadContainer: $("#rbRoomHider"),
                    $lazyOffsetParent: this.$tile,
                }
            );
        }
        this.avatarDisplayHandler.lazyLoadEvent();
    };
}

// Sort a copy so changing the display order preserves the room's original roster order
function getOrderedRoomPlayers(list) {
    if (playerListOrder === "default") {
        return list.toSorted((a, b) => getDefaultPlayerPriority(a.name) - getDefaultPlayerPriority(b.name));
    }
    return list.toSorted((a, b) => {
        if (playerListOrder === "level") {
            const levelDifference = (b.level ?? -1) - (a.level ?? -1);
            if (levelDifference) return levelDifference;
        }
        return a.name.localeCompare(b.name);
    });
}

// Match AMQ's native grouping while preserving roster order within each group
function getDefaultPlayerPriority(name) {
    const friendPriority = socialTab.isFriend(name) ? 0 : 2;
    const blockedPriority = socialTab.isBlocked(name) ? 0 : 1;
    return friendPriority + blockedPriority;
}

// Build the script UI and bind its events
function setup() {
    createGraphicsSettings();
    bindSettingsControls();
    updateSettingsControls();
    window.addEventListener("amq:highlight-friends-changed", refreshHighlightColors);
    bindGameListener("New Rooms", updateNewRoomHosts, { afterClient: true });
    bindGameListener("Room Change", updateChangedRoomHost, { afterClient: true });

    applyStyles();
    AMQ_addScriptData({
        name: "Show Room Players",
        author: "kempanator",
        version: GM_info.script.version,
        link: "https://github.com/kempanator/amq-scripts/raw/main/amqShowRoomPlayers.user.js",
        description: `
            <ul><b>New room tile features:</b>
                <li>1. Friend, blocked, self, and custom colors on the player list</li>
                <li>2. Player/spectator counts in list headers</li>
                <li>3. Click host name to open profile</li>
                <li>4. Invisible friends are no longer hidden</li>
                <li>5. Bug fix for friends list and host avatar not getting updated</li>
            </ul>
        `
    });
}

// Bind a game event, optionally waiting for AMQ's synchronous handlers to finish
function bindGameListener(eventName, handler, { afterClient = false } = {}) {
    const callback = afterClient
        ? data => queueMicrotask(() => handler(data))
        : handler;

    new Listener(eventName, callback).bindListener();
}

// Make host names clickable once AMQ has created the new tiles
function updateNewRoomHosts(data) {
    for (const { id, host } of data.standard) {
        roomBrowser.activeRooms[id]?.clickHostName(host);
    }
}

// Update the host link and avatar after AMQ has updated the tile
function updateChangedRoomHost(data) {
    if (!data.newHost) return;
    const room = roomBrowser.activeRooms[data.roomId];
    if (!room) return;
    room.updateAvatar(data.newHost.avatar);
    room.clickHostName(data.newHost.name);
}

// Add room-list preferences to a collapsible Graphics settings section
function createGraphicsSettings() {
    const $content = createGraphicsSettingsSection("srp", "Show Room Players");
    $content.append(/*html*/`
        <div class="srpSettingsRow">
            <div class="customCheckbox">
                <input type="checkbox" id="srpShowPlayerLevelsCheckbox">
                <label for="srpShowPlayerLevelsCheckbox"><i class="fa fa-check" aria-hidden="true"></i></label>
            </div>
            <label for="srpShowPlayerLevelsCheckbox">Show player levels</label>
        </div>
        <div class="srpSettingsRow">
            <label for="srpPlayerListOrderSelect">Player list order</label>
            <select id="srpPlayerListOrderSelect" class="form-control input-sm">
                <option value="default">Default</option>
                <option value="alphabetical">Alphabetical</option>
                <option value="level">Level</option>
            </select>
        </div>
        <div class="srpSettingsRow">
            <label for="srpPlayerListMaxHeightInput">Player list max height (px)</label>
            <input id="srpPlayerListMaxHeightInput" class="form-control" type="number" min="1" step="1">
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

// Save valid changes and refresh the affected room list UI
function bindSettingsControls() {
    const $settings = $("#srpSettings");
    $settings.find("#srpShowPlayerLevelsCheckbox").on("change", function () {
        showPlayerLevels = this.checked;
        saveSettings();
        applyStyles();
    });
    $settings.find("#srpPlayerListOrderSelect").on("change", function () {
        playerListOrder = this.value;
        saveSettings();
        refreshRoomPlayerLists();
    });
    $settings.find("#srpPlayerListMaxHeightInput").on("change", function () {
        const value = this.valueAsNumber;
        if (!Number.isInteger(value) || value <= 0) {
            this.value = playerListMaxHeight;
            return;
        }
        playerListMaxHeight = value;
        saveSettings();
        applyStyles();
    });
}

// Rebuild existing popovers and let unopened ones build on demand
function refreshRoomPlayerLists() {
    for (const room of Object.values(roomBrowser.activeRooms)) {
        if (room.playerListBuildPending) continue;
        room.playerListBuildPending = true;
        room.buildPlayerAndSpectatorList();
    }
}

// Reflect the current room list preferences in their controls
function updateSettingsControls() {
    const $settings = $("#srpSettings");
    $settings.find("#srpShowPlayerLevelsCheckbox").prop("checked", showPlayerLevels);
    $settings.find("#srpPlayerListOrderSelect").val(playerListOrder);
    $settings.find("#srpPlayerListMaxHeightInput").val(playerListMaxHeight);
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
        showPlayerColors: true,
        showCustomColors: true,
        showPlayerLevels: true,
        playerListOrder: "alphabetical",
        playerListMaxHeight: 300
    };
    const savedSettings = readStorageObject("showRoomPlayers");

    if (typeof savedSettings.showPlayerColors === "boolean") {
        settings.showPlayerColors = savedSettings.showPlayerColors;
    }
    if (typeof savedSettings.showCustomColors === "boolean") {
        settings.showCustomColors = savedSettings.showCustomColors;
    }
    if (typeof savedSettings.showPlayerLevels === "boolean") {
        settings.showPlayerLevels = savedSettings.showPlayerLevels;
    }
    if (["default", "alphabetical", "level"].includes(savedSettings.playerListOrder)) {
        settings.playerListOrder = savedSettings.playerListOrder;
    }
    if (Number.isInteger(savedSettings.playerListMaxHeight) && savedSettings.playerListMaxHeight > 0) {
        settings.playerListMaxHeight = savedSettings.playerListMaxHeight;
    }
    return settings;
}

// Load the Highlight Friends preferences used by this script
function loadHighlightSettings() {
    const settings = {
        smColorSelfColor: "#80c7ff",
        smColorFriendColor: "#80ff80",
        smColorBlockedColor: "#ff8080",
        customColors: []
    };
    const savedSettings = readStorageObject("highlightFriendsSettings");

    for (const key of [
        "smColorSelfColor", "smColorFriendColor", "smColorBlockedColor"
    ]) {
        if (typeof savedSettings[key] === "string") settings[key] = savedSettings[key];
    }
    settings.customColors = normalizeCustomColors(savedSettings.customColors);
    return settings;
}

// Normalize saved color groups before building player lookups or CSS
function normalizeCustomColors(value) {
    if (!Array.isArray(value)) return [];
    const colors = [];
    for (const group of value) {
        if (!group || typeof group !== "object" || Array.isArray(group)) continue;
        const players = Array.isArray(group.players)
            ? group.players.filter(player => typeof player === "string")
            : [];
        colors.push({
            enabled: typeof group.enabled === "boolean" ? group.enabled : true,
            color: typeof group.color === "string" ? group.color : "#80c7ff",
            shadow: typeof group.shadow === "string" ? group.shadow : "#228dff",
            players
        });
    }
    return colors;
}

// Save settings
function saveSettings() {
    localStorage.setItem("showRoomPlayers", JSON.stringify({
        showPlayerColors,
        showCustomColors,
        showPlayerLevels,
        playerListOrder,
        playerListMaxHeight
    }));
}

// Recolor existing room entries after palette or group membership changes
function refreshHighlightColors() {
    applyStyles();
    $(".rbrPlayerListEntry[data-srp-player-name]").each(function () {
        applyPlayerColors($(this), this.getAttribute("data-srp-player-name"));
    });
}

// Identify the player's relationship in display priority order
function getPlayerRelationship(name) {
    if (name === selfName) return "self";
    if (socialTab.isFriend(name)) return "friend";
    if (socialTab.isBlocked(name)) return "blocked";
    return "";
}

// Retain player identity while updating relationship classes and the winning custom group
function applyPlayerColors($entry, name) {
    $entry.attr("data-srp-player-name", name)
        .attr("data-hf-color-group", customColorGroupIndex.get(name.toLowerCase()) ?? null)
        .removeClass("self friend blocked")
        .addClass(getPlayerRelationship(name));
}

// Refresh membership and compose the fixed and configurable room-list styles
function applyStyles() {
    const hfSettings = loadHighlightSettings();
    customColorGroupIndex = buildCustomColorGroupIndex(hfSettings.customColors);
    const css = [createBaseStyles(), createPlayerListStyles(hfSettings)].join("\n");
    let style = document.getElementById("showRoomPlayersStyle");
    if (!style) {
        style = document.createElement("style");
        style.id = "showRoomPlayersStyle";
        document.head.appendChild(style);
    }
    style.textContent = css.trim();
}

// Index the last matching group for each player, including disabled groups
function buildCustomColorGroupIndex(groups) {
    const groupIndex = new Map();
    for (const [index, group] of groups.entries()) {
        for (const player of group.players) {
            groupIndex.set(player.toLowerCase(), index);
        }
    }
    return groupIndex;
}

// Keep fixed settings and room-tile layout separate from saved preferences
function createBaseStyles() {
    return /*css*/`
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
        #srpSettings .srpSettingsRow {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 6px;
        }
        #srpSettings .srpSettingsRow + .srpSettingsRow {
            margin-top: 10px;
        }
        #srpSettings .srpSettingsRow > label {
            margin: 0;
            font-weight: normal;
            cursor: pointer;
        }
        #srpPlayerListMaxHeightInput {
            width: 78px;
            height: 28px;
            padding: 2px 6px;
            color: black;
        }
        #srpPlayerListOrderSelect {
            width: auto;
        }
        .rbRoom {
            overflow: visible;
        }
        .rbrPlayerListContainer {
            padding: 10px;
            transition: opacity .2s linear;
            scrollbar-color: color-mix(in srgb, currentColor 35%, transparent) transparent;
            scrollbar-width: thin;
        }
    `;
}

// Build level visibility, height, and palette rules from the current settings
function createPlayerListStyles(hfSettings) {
    const rules = [/*css*/`
        .rbrPlayerListContainer {
            max-height: ${playerListMaxHeight}px;
        }
    `];
    if (!showPlayerLevels) rules.push(/*css*/`
        .rbrPlayerListEntry {
            justify-content: center;
        }
        .rbrPlayerListEntryLevel {
            display: none;
        }
    `);
    if (showPlayerColors) rules.push(/*css*/`
        .rbrPlayerListEntry.self .rbrPlayerListEntryName {
            color: ${hfSettings.smColorSelfColor};
        }
        .rbrPlayerListEntry.friend .rbrPlayerListEntryName {
            color: ${hfSettings.smColorFriendColor};
        }
        .rbrPlayerListEntry.blocked .rbrPlayerListEntryName {
            color: ${hfSettings.smColorBlockedColor};
        }
    `);
    if (showCustomColors) {
        hfSettings.customColors.forEach((group, index) => {
            if (!group.enabled) return;
            rules.push(/*css*/`
                .rbrPlayerListEntry[data-hf-color-group="${index}"] .rbrPlayerListEntryName {
                    color: ${group.color};
                }
            `);
        });
    }
    return rules.join("\n");
}

startScript();
