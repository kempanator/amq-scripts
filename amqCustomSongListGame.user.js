// ==UserScript==
// @name         AMQ Custom Song List Game
// @namespace    https://github.com/kempanator
// @version      0.122
// @description  Play a simulated AMQ solo or multiplayer quiz with a custom song list
// @author       kempanator
// @match        https://*.animemusicquiz.com/*
// @require      https://github.com/joske2865/AMQ-Scripts/raw/master/common/amqScriptInfo.js
// @downloadURL  https://github.com/kempanator/amq-scripts/raw/main/amqCustomSongListGame.user.js
// @updateURL    https://github.com/kempanator/amq-scripts/raw/main/amqCustomSongListGame.user.js
// @grant        GM_xmlhttpRequest
// @connect      myanimelist.net
// ==/UserScript==

/*
CSL is a simulated quiz that replicates AMQ's real quiz functionality with a custom song list.
Song lists can be imported from various formats.
In multiplayer, a host runs the quiz and synchronizes players through room chat.

How to start a custom song list game:
  1. Create a solo or multiplayer lobby (all players need this script)
  2. Click the CSL button in the top right
  3. Create or upload a list in the song list tab
  4. Change settings in the settings tab
  5. Fix any invalid answers in the answer tab
  6. Click start to play the quiz

Supported upload files:
  1. Anisongdb json
  2. Official AMQ song history export
  3. Joseph song list script export
  4. Blissfulyoshi ranked song list

Some considerations:
  1. The quiz is not real so you do not earn XP
  1. Anisongdb is unavailable during ranked, please prepare some json files in advance
  2. Anime titles that were changed recently in AMQ will be incorrect if anisongdb never updated it
  3. Keep duplicates in the song list if you want to use any acceptable title for each
*/

"use strict";
if (typeof Listener === "undefined") return;

// === State, protocol, scheduling, initialization ===

const anisongdbApiBase = "https://anisongdb.com/api/";
const anisongdbClientId = "amqCustomSongListGame";
const anisongdbSearchModes = {
    "anime": { label: "Anime", filter: "anime_search_filter" },
    "artist": { label: "Artist", filter: "artist_search_filter" },
    "song": { label: "Song", filter: "song_name_search_filter" },
    "composer": { label: "Composer", filter: "composer_search_filter" },
    "season": { label: "Season", parameter: "season" },
    "ann id": { label: "Ann Id", parameter: "ann_ids" },
    "mal id": { label: "Mal Id", parameter: "mal_ids" },
    "ann song id": { label: "Ann Song Id", parameter: "ann_song_ids" },
    "amq song id": { label: "Amq Song Id", parameter: "amq_song_ids" }
};
const ANIME_VINTAGE_SEASON_ORDER = { winter: 0, spring: 1, summer: 2, fall: 3 };
const AMQ_VINTAGE_KEY_PREFIX = "song_library.anime_entry.vintage.";
let CSLButtonCSS;
let showCSLMessages;
let replacedAnswers;
let malClientId;
let editor;
let songOrderType = "random";
let startPointRange = [0, 100];
let difficultyRange = [0, 100];
let cslMediaPopoverButton;
let autocompleteInput;
let nextAutocompleteRequestAt = 0;
let cslController;
let hotkeyController;

// Keep derived answers out of imported records and merged JSON
const cslSharedTitles = new WeakMap();

const hotkeyActions = {
    cslgWindow: {
        label: "Open this window",
        run: () => {
            $("#cslgSettingsModal").is(":visible") ? closeSettingsModal() : openSettingsModal();
        }
    },
    start: {
        label: "Start CSL",
        run: () => {
            validateStart();
        }
    },
    stop: {
        label: "Stop CSL",
        run: () => {
            cslController.stop();
        }
    },
    mergeAll: {
        label: "Add all to merged",
        run: () => {
            mergeCurrentSongList();
        }
    },
    clearSongList: {
        label: "Clear song list",
        run: () => {
            if (quiz.inQuiz) return;
            clearCurrentSongList();
        }
    },
    downloadSongList: {
        label: "Download song list",
        run: () => downloadCslPlaylist(false)
    },
    transferMerged: {
        label: "Use merged list",
        run: () => {
            if (quiz.inQuiz) return;
            transferMergedToCurrentSongList();
        }
    },
    clearMerged: {
        label: "Clear merged",
        run: () => {
            clearMergedSongList();
        }
    },
    downloadMerged: {
        label: "Download merged",
        run: () => downloadCslPlaylist(true)
    }
};

// Centralize the limits of the chat transport and quiz lifecycle
const CSL = Object.freeze({
    prefix: "§CSL",
    frameLength: 150,
    maxFragments: 128,
    // Include JSON escaping overhead for 64 answers of up to 512 UTF-8 bytes each
    maxResultFragments: 1024,
    maxResultBytes: 262144,
    maxSession: 2 ** 20 - 1,
    maxMessageId: 2 ** 20 - 1,
    maxRound: 2 ** 14 - 1,
    maxPlayers: 64,
    maxRevision: 10000,
    maxBytes: 32768,
    maxAssemblies: 64,
    sendSpacing: 50,
    ackDelay: 150,
    prepareRetry: 2500,
    replayWindow: 16,
    replayDelay: 1600,
    watchdogGrace: 4000,
    quietTime: 30000,
    repairDelay: 1600,
    cacheTime: 90000,
    bufferTime: 12000,
    volumeFallback: -20,
    volumeStartupTimeout: 500,
    volumeLookAhead: 3,
    volumeLookupTimeout: 2500,
    deliveryGrace: 1200,
    soloAnswerDelay: 500,
    collectTime: 6000,
    revealTime: 25000,
    fastRevealTime: 6000,
    announcementDelay: 500,
    syncDelay: 4200
});

// Manual lobby prompts and their replies
const CSL_LOBBY_COMMAND = Object.freeze({
    AUTOCOMPLETE: {
        command: "§CSL?A",
        reply: () => `Autocomplete: ${autoCompleteController.list.length ? "✅" : "⛔"}`
    },
    VERSION: {
        command: "§CSL?V",
        reply: () => `CSL Version: ${GM_info.script.version}`
    },
    MESSAGES: {
        command: "§CSL?M",
        reply: () => `CSL Messages: ${showCSLMessages ? "Enabled" : "Disabled"}`
    }
});

// Fixed roster indexes identify each participant throughout a quiz
const CSL_ROSTER_FIELDS = ["id", "name"];

// Keep positional wire records separate from the descriptive objects used by the game
const CSL_CONFIG_FIELDS = ["totalSongs", "guessTime", "extraGuessTime", "scoreType", "lives", "fastSkip", "fullSongRange", "quizId", "startTime"];
const CSL_MEDIA_FIELDS = ["audio", "video480", "video720", "sample", "volume"];
// Volume slots on the wire follow MP3, 480p, 720p order
const CSL_MEDIA_QUALITIES = [[0, "audio"], [480, "video480"], [720, "video720"]];
const CSL_SONG_FIELDS = [
    "animeRomajiName", "animeEnglishName", "altAnimeNames", "altAnimeNamesAnswers",
    "songArtist", "artistInfo", "arrangerInfo", "composerInfo", "songName",
    "songType", "songTypeNumber", "songDifficulty", "animeType", "animeVintage",
    "annId", "malId", "kitsuId", "aniListId", "animeTags", "animeGenre",
    "rebroadcast", "dub", "annSongId", "audio", "video480", "video720"
];
const CSL_RESULT_FIELDS = CSL_SONG_FIELDS.filter(field => !CSL_MEDIA_FIELDS.includes(field));

// Explicit five-bit message IDs are independent of declaration order
const CSL_MESSAGES = {
    BEGIN: { id: 1, fields: ["config", "roster"], host: true },
    PREPARE: { id: 2, fields: [...CSL_MEDIA_FIELDS, "targets"], host: true },
    READY: { id: 3, fields: ["ok"] },
    PLAY: { id: 4, fields: ["q"], host: true, sequenced: true, phases: ["starting", "buffering", "revealing", "waiting"] },
    LOCK: { id: 5, fields: ["q"], host: true, sequenced: true, phases: ["guessing", "waiting"] },
    COLLECT: { id: 6, fields: ["q", "commits"], host: true, sequenced: true, phases: ["locking", "waiting"] },
    COMMIT: { id: 7, fields: ["revision", "hash"] },
    COMMIT_ACK: { id: 8, fields: ["revisions"], host: true },
    REVEAL: { id: 9, fields: ["revision", "answer", "secret"] },
    REVEAL_ACK: { id: 10, fields: ["verified"], host: true },
    RESULT: { id: 11, fields: ["q", "players", "song", "finished"], host: true, sequenced: true, phases: ["collecting", "waiting"], large: true },
    FINAL: { id: 12, fields: ["q", "places"], host: true, sequenced: true, phases: ["revealing", "waiting"] },
    PAUSE: { id: 13, fields: ["q", "paused"], host: true, sequenced: true },
    CONNECTION: { id: 14, fields: ["q", "index", "connected", "activeFrom"], host: true, sequenced: true },
    STOP: { id: 15, fields: ["q"], host: true, sequenced: true },
    ANNOUNCE: { id: 16, fields: ["q", "phase"], host: true },
    SYNC: { id: 17, fields: ["nonce"] },
    SNAPSHOT: { id: 18, fields: ["to", "nonce", "config", "players", "q", "phase", "media", "result", "commits", "paused", "ranks"], host: true, large: true },
    REPAIR: { id: 19, fields: ["to", "id", "missing"] },
    SKIP: { id: 20, fields: ["phase", "enabled", "revision"] },
    REPLAY: { id: 21, fields: ["first", "last"] },
    PING: { id: 22, fields: ["q"] }
};
const CSL_MESSAGE = Object.freeze(Object.fromEntries(Object.entries(CSL_MESSAGES).map(([name, message]) => [name, message.id])));
const CSL_PROTOCOL = Object.fromEntries(Object.values(CSL_MESSAGES).map(message => [message.id, message]));
const chatCodec = createChatCodec();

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
    editor = new CslSongListEditor();
    const settings = loadSettings();
    showCSLMessages = settings.showCSLMessages;
    malClientId = settings.malClientId;
    CSLButtonCSS = settings.CSLButtonCSS;
    replacedAnswers = settings.replacedAnswers;
    hotkeyController = new HotkeyController({
        actions: hotkeyActions,
        savedBindings: settings.hotKeys,
        onChange: saveSettings
    });
    cslController = new CslController();
}

// Build the editor and attach the custom quiz runtime once AMQ is ready
function setup() {
    cslController.install();
    createCslSettingsModal();
    if (autoCompleteController.list.length) refreshCslAutocomplete();
    bindWindowControls();
    initializeSettingsControls();
    setupHotkeys();
    applyStyles();
    registerScriptInfo();
}

// Measure durations independently of system-clock adjustments
function cslNow() {
    return performance.now();
}

// Serialize a known record without repeating its field names
function cslPackRecord(fields, value) {
    return fields.map(field => value[field] ?? null);
}

// Restore only records with the expected number of fields
function cslUnpackRecord(fields, row) {
    if (!Array.isArray(row) || row.length !== fields.length) return null;
    return Object.fromEntries(fields.map((field, index) => [field, row[index]]));
}

// Two bytes per roster slot keep even 64 maximum revisions in a single chat frame
function cslPackRevisions(revisions) {
    return btoa(revisions.map(revision => String.fromCharCode(revision >> 8, revision & 255)).join(""));
}

// Reject partial revisions and indexes outside the supported answer range
function cslUnpackRevisions(encoded) {
    if (typeof encoded !== "string" || encoded.length > 172 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded) || encoded.length % 4) return null;
    const bytes = atob(encoded);
    if (bytes.length % 2 || bytes.length > CSL.maxPlayers * 2) return null;
    const revisions = [];
    for (let i = 0; i < bytes.length; i += 2) {
        const revision = bytes.charCodeAt(i) * 256 + bytes.charCodeAt(i + 1);
        if (revision > CSL.maxRevision) return null;
        revisions.push(revision);
    }
    return revisions;
}

// Share identical answers, pack status flags and store elapsed time in milliseconds
function cslPackPlayers(players, withRoster) {
    const answers = new Map();
    const rows = players.map(player => {
        const flags = Number(player.connected) + (player.correct ? 2 : 0);
        const row = [player.score, player.correctGuesses, player.reviveScore, player.eliminated, player.activeFrom, flags];
        if (player.answer !== undefined) {
            if (!answers.has(player.answer)) answers.set(player.answer, answers.size);
            row.push(answers.get(player.answer), Math.round(player.time * 1000));
        }
        if (withRoster) row.push(player.id, player.name);
        return row;
    });
    return [[...answers.keys()], rows];
}

// Restore the scoreboard while leaving result identities to the session's fixed roster
function cslUnpackPlayers(data, withRoster, withAnswers) {
    if (!Array.isArray(data) || data.length !== 2) return null;
    const [answers, rows] = data;
    if (!Array.isArray(rows) || !rows.length || rows.length > CSL.maxPlayers) return null;
    if (!Array.isArray(answers) || answers.length > rows.length || !answers.every(answer => typeof answer === "string" && answer.length <= 512)) return null;
    const players = [];
    for (const row of rows) {
        if (!Array.isArray(row) || row.length !== 6 + (withAnswers ? 2 : 0) + (withRoster ? 2 : 0)) return null;
        const [score, correctGuesses, reviveScore, eliminated, activeFrom, flags, index, ms] = row;
        if (!Number.isInteger(flags) || flags < 0 || flags > (withAnswers ? 3 : 1)) return null;
        const player = { score, correctGuesses, reviveScore, eliminated, activeFrom, connected: Boolean(flags & 1) };
        if (withAnswers) {
            if (!Number.isInteger(index) || index < 0 || index >= answers.length || !Number.isInteger(ms)) return null;
            Object.assign(player, { correct: Boolean(flags & 2), answer: answers[index], time: ms / 1000 });
        }
        if (withRoster) Object.assign(player, { id: row.at(-2), name: row.at(-1) });
        players.push(player);
    }
    return players;
}

// Encode finishing places in roster order, independent of AMQ's player IDs
function cslPackPlaces(players, ranks) {
    const places = new Map(ranks.map(rank => [rank.id, rank.place]));
    return players.map(player => places.get(player.id));
}

// Rebuild the ordered standings expected by the native results view
function cslUnpackPlaces(players, places) {
    if (!Array.isArray(places) || places.length !== players.length) return null;
    if (!places.every(place => Number.isInteger(place) && place >= 1 && place <= players.length)) return null;
    return players.map(({ id }, index) => ({ id, place: places[index] })).sort((a, b) => a.place - b.place || a.id - b.id);
}

// Compact chat records without changing the objects consumed by game presentation
function cslPack(type, value) {
    if (type === CSL_MESSAGE.READY) return value.ok ? 1 : 0;
    if (type === CSL_MESSAGE.COMMIT_ACK) return cslPackRevisions(value.revisions);
    const packed = { ...value };
    if (value.config) packed.config = cslPackRecord(CSL_CONFIG_FIELDS, value.config);
    if (value.roster) packed.roster = value.roster.map(player => cslPackRecord(CSL_ROSTER_FIELDS, player));
    if (value.players) packed.players = cslPackPlayers(value.players, type === CSL_MESSAGE.SNAPSHOT);
    if (value.song) packed.song = cslPackRecord(CSL_RESULT_FIELDS, value.song);
    if (value.ranks) packed.ranks = cslPackPlaces(value.players, value.ranks);
    if (value.media) packed.media = value.media.map(([round, media]) => [round, cslPackRecord(CSL_MEDIA_FIELDS, media)]);
    if (value.result) packed.result = [cslPackRecord(CSL_SONG_FIELDS, value.result.song), value.result.finished];
    if (value.commits) packed.commits = cslPackRevisions(value.commits);
    const fields = CSL_PROTOCOL[type].fields;
    return fields.length === 1 ? packed[fields[0]] : cslPackRecord(fields, packed);
}

// Validate positional records before discovery, scoring or AMQ presentation
function cslUnpack(type, value) {
    const fields = CSL_PROTOCOL[type]?.fields;
    if (!fields) return null;
    if (type === CSL_MESSAGE.READY) return value === 0 || value === 1 ? { ok: value === 1 } : null;
    if (type === CSL_MESSAGE.COMMIT_ACK) {
        const revisions = cslUnpackRevisions(value);
        return revisions && { revisions };
    }
    const unpacked = fields.length === 1 ? { [fields[0]]: value } : cslUnpackRecord(fields, value);
    if (!unpacked) return null;
    if (unpacked.config !== undefined) unpacked.config = cslUnpackRecord(CSL_CONFIG_FIELDS, unpacked.config);
    if (type === CSL_MESSAGE.PREPARE && unpacked.targets === null) delete unpacked.targets;
    if (type === CSL_MESSAGE.BEGIN) {
        if (!Array.isArray(unpacked.roster) || unpacked.roster.length > CSL.maxPlayers) return null;
        unpacked.roster = unpacked.roster.map(row => cslUnpackRecord(CSL_ROSTER_FIELDS, row));
        if (unpacked.roster.includes(null)) return null;
    }
    if (type === CSL_MESSAGE.RESULT || type === CSL_MESSAGE.SNAPSHOT) {
        unpacked.players = cslUnpackPlayers(unpacked.players, type === CSL_MESSAGE.SNAPSHOT, type === CSL_MESSAGE.RESULT || Boolean(unpacked.result));
        if (!unpacked.players) return null;
    }
    if (type === CSL_MESSAGE.RESULT) unpacked.song = cslUnpackRecord(CSL_RESULT_FIELDS, unpacked.song);
    if (unpacked.commits != null) {
        unpacked.commits = cslUnpackRevisions(unpacked.commits);
        if (!unpacked.commits) return null;
    }
    if (type === CSL_MESSAGE.SNAPSHOT) {
        if (!Array.isArray(unpacked.media) || unpacked.media.length > 2) return null;
        const media = [];
        for (const row of unpacked.media) {
            if (!Array.isArray(row) || row.length !== 2) return null;
            const item = cslUnpackRecord(CSL_MEDIA_FIELDS, row[1]);
            if (!item) return null;
            media.push([row[0], item]);
        }
        unpacked.media = media;
        if (unpacked.result === null) delete unpacked.result;
        else {
            unpacked.result = cslUnpackRecord(["song", "finished"], unpacked.result);
            if (!unpacked.result) return null;
            unpacked.result.song = cslUnpackRecord(CSL_SONG_FIELDS, unpacked.result.song);
        }
        if (unpacked.ranks !== null) {
            unpacked.ranks = cslUnpackPlaces(unpacked.players, unpacked.ranks);
            if (!unpacked.ranks) return null;
        }
        if (unpacked.commits === null) delete unpacked.commits;
    }
    return unpacked;
}

// Clone plain records before they cross editor, session, or network boundaries
function cslClone(value) {
    return JSON.parse(JSON.stringify(value));
}

/*
Chat encoding: bytes are read most-significant bit first into 15-bit symbols.
A final 1-7 bits uses the ending alphabet; 8-14 bits uses the primary alphabet.
Final symbols are padded with zero bits. Empty input has no symbols.
The fixed range order is part of the format; do not select characters at runtime.
*/

// Own the chat encoding's alphabet, byte buffers, and fixed-width integers
function createChatCodec() {
    const bitsPerSymbol = 15;
    const endingBits = 7;
    const primarySize = 32768;
    const ranges = [
        [0x4E00, 0x9FFF], [0x3400, 0x4DBF], [0xA000, 0xA48C],
        [0x1401, 0x166D], [0x166F, 0x167F], [0x2190, 0x2199],
        [0x219C, 0x21AD], [0x21AF, 0x21CC], [0x21D0, 0x2203],
        [0x2205, 0x2208], [0x220A, 0x220B], [0x220D, 0x2223],
        [0x2225, 0x2225], [0x2227, 0x222B], [0x222E, 0x222E],
        [0x2231, 0x2240], [0x2242, 0x2243], [0x2245, 0x2246],
        [0x2248, 0x2248], [0x224A, 0x225F], [0x2261, 0x2261],
        [0x2263, 0x226C], [0x2272, 0x2273], [0x2276, 0x2277],
        [0x227A, 0x227F], [0x2282, 0x2283], [0x2286, 0x2287],
        [0x228A, 0x22AB], [0x22B0, 0x22DF], [0x22E4, 0x22E9],
        [0x22EE, 0x2307], [0x230C, 0x2328], [0x232B, 0x2429],
        [0x2440, 0x244A], [0x24EB, 0x2767], [0x2776, 0x27C4],
        [0x27C7, 0x27E5], [0x27F0, 0x27FF], [0x2801, 0x2982],
        [0x2999, 0x29D7], [0x29DC, 0x29FB], [0x29FE, 0x2A0B],
        [0x2A0D, 0x2A73], [0x2A77, 0x2ADB], [0x2ADD, 0x2B73],
        [0x2B76, 0x2BFF], [0x18B0, 0x18F5], [0x13A0, 0x13F5],
        [0xAB70, 0xABBF], [0x3105, 0x312F], [0x31A0, 0x31BF],
        [0x10D0, 0x10FA], [0x10FD, 0x10FF], [0x1C90, 0x1CBA],
        [0x1CBD, 0x1CBF], [0x0250, 0x02AF], [0x0531, 0x0556],
        [0x0560, 0x0586], [0x0588, 0x0588], [0x0402, 0x0402],
        [0x0404, 0x0406], [0x0408, 0x040B], [0x040F, 0x0418],
        [0x041A, 0x0438], [0x043A, 0x044F], [0x0452, 0x0452],
        [0x0454, 0x0456], [0x0458, 0x045B], [0x045F, 0x0475],
        [0x0478, 0x0482], [0x048A, 0x04C0], [0x04C3, 0x04CF],
        [0x04D4, 0x04D5], [0x04D8, 0x04D9], [0x04E0, 0x04E1],
        [0x04E8, 0x04E9], [0x04F6, 0x04F7], [0x04FA, 0x052F],
        [0x1200, 0x1248], [0x124A, 0x124D], [0x1250, 0x1256],
        [0x1258, 0x1258], [0x125A, 0x125D], [0x1260, 0x1288],
        [0x128A, 0x128D], [0x1290, 0x12B0], [0x12B2, 0x12B5],
        [0x12B8, 0x12BE], [0x12C0, 0x12C0], [0x12C2, 0x12C5],
        [0x12C8, 0x12D6], [0x12D8, 0x1310], [0x1312, 0x1315],
        [0x1318, 0x134D]
    ];
    const invalidSymbol = 0xFFFF;
    const reverseLookup = new Uint16Array(65536).fill(invalidSymbol);
    const characters = [];
    for (const [first, last] of ranges) {
        for (let codePoint = first; codePoint <= last; codePoint++) {
            reverseLookup[codePoint] = characters.length;
            characters.push(String.fromCharCode(codePoint));
        }
    }
    const primaryAlphabet = characters.slice(0, primarySize);
    const endingAlphabet = characters.slice(primarySize);

    return {
        encode(bytes) {
            let output = "";
            let buffer = 0;
            let bufferBits = 0;
            for (const byte of bytes) {
                buffer = buffer * 256 + byte;
                bufferBits += 8;
                if (bufferBits < bitsPerSymbol) continue;

                bufferBits -= bitsPerSymbol;
                const divisor = 2 ** bufferBits;
                const symbolValue = Math.floor(buffer / divisor);
                output += primaryAlphabet[symbolValue];
                buffer %= divisor;
            }
            if (bufferBits === 0) return output;

            const useEnding = bufferBits <= endingBits;
            const symbolBits = useEnding ? endingBits : bitsPerSymbol;
            const finalAlphabet = useEnding ? endingAlphabet : primaryAlphabet;
            const symbolValue = buffer * 2 ** (symbolBits - bufferBits);
            return output + finalAlphabet[symbolValue];
        },

        decode(text, maxBytes = Infinity) {
            if (text.length > Math.ceil(maxBytes * 8 / bitsPerSymbol)) throw new Error("Decoded data is too large");
            if (text.length === 0) return new Uint8Array(0);

            const lastValue = reverseLookup[text.charCodeAt(text.length - 1)];
            if (lastValue === invalidSymbol) throw new Error("Invalid encoded character");
            const finalBits = lastValue >= primarySize ? endingBits : bitsPerSymbol;
            const totalBits = (text.length - 1) * bitsPerSymbol + finalBits;
            const byteLength = Math.floor(totalBits / 8);
            if (text.length !== Math.ceil(byteLength * 8 / bitsPerSymbol)) throw new Error("Invalid encoded ending length");
            if (byteLength > maxBytes) throw new Error("Decoded data is too large");

            const bytes = new Uint8Array(byteLength);
            let buffer = 0;
            let bufferBits = 0;
            let bytesWritten = 0;
            for (let index = 0; index < text.length; index++) {
                const lookupValue = reverseLookup[text.charCodeAt(index)];
                if (lookupValue === invalidSymbol) throw new Error("Invalid encoded character");

                const isEnding = lookupValue >= primarySize;
                if (isEnding && index !== text.length - 1) throw new Error("Invalid encoded ending position");
                const symbolBits = isEnding ? endingBits : bitsPerSymbol;
                const symbolValue = isEnding ? lookupValue - primarySize : lookupValue;
                buffer = buffer * 2 ** symbolBits + symbolValue;
                bufferBits += symbolBits;

                while (bufferBits >= 8) {
                    bufferBits -= 8;
                    const divisor = 2 ** bufferBits;
                    bytes[bytesWritten++] = Math.floor(buffer / divisor);
                    buffer %= divisor;
                }
            }
            if (buffer !== 0) throw new Error("Invalid encoded padding");
            return bytes;
        },

        encodeInteger(integer, width) {
            const invalidValue = !Number.isSafeInteger(integer) || integer < 0;
            const invalidWidth = !Number.isInteger(width) || width < 1;
            if (invalidValue || invalidWidth || integer >= primarySize ** width) throw new Error("Invalid encoding integer or width");

            const digits = new Array(width);
            for (let index = width - 1; index >= 0; index--) {
                digits[index] = primaryAlphabet[integer % primarySize];
                integer = Math.floor(integer / primarySize);
            }
            return digits.join("");
        },

        decodeInteger(text) {
            if (text.length === 0) return null;
            let integer = 0;
            for (const character of text) {
                const digit = reverseLookup[character.charCodeAt(0)];
                if (digit >= primarySize) return null;
                integer = integer * primarySize + digit;
                if (!Number.isSafeInteger(integer)) return null;
            }
            return integer;
        },

        isCharacter(character) {
            if (typeof character !== "string" || character.length !== 1) return false;
            return reverseLookup[character.charCodeAt(0)] !== invalidSymbol;
        }
    };
}

// Encode Unicode JSON within the existing decoded-byte limit
function cslEncode(value, maxBytes = CSL.maxBytes) {
    const bytes = new TextEncoder().encode(JSON.stringify(value));
    if (bytes.length > maxBytes) throw new Error("CSL message is too large");
    return chatCodec.encode(bytes);
}

// Decode and bound an assembled JSON message before interpreting its contents
function cslDecode(text, maxBytes = CSL.maxBytes) {
    const bytes = chatCodec.decode(text, maxBytes);
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
}

// Pack a 60-bit header as two exact 30-bit integers without losing numeric precision
function cslFrameHeader(session, id, round, type, fragmented) {
    if (!Number.isInteger(type) || !CSL_PROTOCOL[type]) throw new Error("Invalid CSL message type");
    if (!Number.isInteger(id) || id < 1 || id > CSL.maxMessageId) throw new Error("Invalid CSL message ID");
    if (!Number.isInteger(round) || round < 0 || round > CSL.maxRound) throw new Error("Invalid CSL round");
    const bytes = atob(session.replaceAll("-", "+").replaceAll("_", "/"));
    const sessionValue = bytes.charCodeAt(0) * 65536 + bytes.charCodeAt(1) * 256 + bytes.charCodeAt(2);
    // Split the round across the spare 10 and 4 bits beside the session and message IDs
    const sessionWord = sessionValue * 1024 + Math.floor(round / 16);
    const messageWord = id * 1024 + (round % 16) * 64 + type * 2 + Number(fragmented);
    return CSL.prefix + chatCodec.encodeInteger(sessionWord, 2) + chatCodec.encodeInteger(messageWord, 2);
}

// Reserve a second fragment digit only for messages carrying the full scoreboard
function cslParseFrame(text) {
    if (typeof text !== "string" || text.length > CSL.frameLength || !text.startsWith(CSL.prefix)) return null;
    if (text.length <= 8) return null;
    const sessionWord = chatCodec.decodeInteger(text.slice(4, 6));
    const messageWord = chatCodec.decodeInteger(text.slice(6, 8));
    if (sessionWord === null || messageWord === null) return null;
    const session = cslSessionId(Math.floor(sessionWord / 1024));
    const id = Math.floor(messageWord / 1024);
    const round = (sessionWord % 1024) * 16 + Math.floor(messageWord / 64) % 16;
    const type = Math.floor(messageWord / 2) % 32;
    const fragmented = Boolean(messageWord % 2);
    if (id < 1 || !CSL_PROTOCOL[type]) return null;
    const large = CSL_PROTOCOL[type].large;
    const limit = large ? CSL.maxResultFragments : CSL.maxFragments;
    const headerLength = fragmented ? (large ? 10 : 9) : 8;
    if (text.length <= headerLength) return null;
    const fragmentInfo = fragmented ? chatCodec.decodeInteger(text.slice(8, headerLength)) : 0;
    if (fragmentInfo === null) return null;
    const index = fragmentInfo % limit;
    const count = Math.floor(fragmentInfo / limit) + 1;
    if (count < (fragmented ? 2 : 1) || count > limit || index >= count) return null;
    const fragment = text.slice(headerLength);
    for (const character of fragment) if (!chatCodec.isCharacter(character)) return null;
    return { session, id, round, type, index, count, fragment };
}

// Match only the reserved lobby prompts, keeping their regular chat replies visible
function cslLobbyCommand(text) {
    return Object.values(CSL_LOBBY_COMMAND).find(entry => entry.command === text);
}

// Generate hexadecimal recovery nonces and answer secrets with the browser RNG
function cslRandom(bytes = 6) {
    return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), byte => byte.toString(16).padStart(2, "0")).join("");
}

// Format a 20-bit session as four base64url characters, generating one when omitted
function cslSessionId(value = crypto.getRandomValues(new Uint32Array(1))[0] & CSL.maxSession) {
    const bytes = [value >>> 16, (value >>> 8) & 255, value & 255];
    return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_");
}

// Bind an answer commitment to its exact session, round, roster index, revision, and secret
async function cslCommitment(session, round, index, revision, answer, secret) {
    const data = new TextEncoder().encode(JSON.stringify([session, round, index, revision, answer, secret]));
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
    return btoa(Array.from(hash, byte => String.fromCharCode(byte)).join("")).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

// === Scoring and round lifecycle ===

// Match accepted titles using the fixed answer set captured at quiz start
function cslCorrect(song, answer) {
    return Boolean(answer) && song.acceptedAnswers.includes(answer.trim().toLowerCase());
}

// Score the round's original participants even if they leave or reconnect before results
function cslScore(players, answers, song, config, round, participants) {
    const correct = new Map(players.map(player => {
        const answer = answers[player.id]?.answer || "";
        return [player.id, participants.has(player.id) && cslCorrect(song, answer)];
    }));
    const livingCorrect = players.length === 1 || players.some(player => player.score > 0 && correct.get(player.id));
    return players.map(player => {
        const result = {
            ...player,
            correct: correct.get(player.id),
            answer: answers[player.id]?.answer || "",
            time: answers[player.id]?.time ?? config.guessTime + config.extraGuessTime
        };
        if (!participants.has(player.id)) return result;
        if (result.correct) result.correctGuesses++;
        if (config.scoreType === 4) {
            if (player.score > 0 && !result.correct && livingCorrect) {
                result.score--;
                if (!result.score) result.eliminated = round;
            }
            else if (player.score === 0 && result.correct) {
                if (player.reviveScore < 2) result.reviveScore++;
                else if (!livingCorrect) {
                    result.score = 1;
                    result.reviveScore = 0;
                    result.eliminated = null;
                }
            }
        }
        else if (result.correct) result.score++;
        return result;
    });
}

// Rank ties consistently and retain elimination order in lives mode
function cslStandings(players, scoreType) {
    const rankValues = player => {
        if (scoreType !== 4) return [player.score];
        const alive = player.connected && player.score > 0;
        return [alive ? 1 : 0, alive ? player.score : player.eliminated ?? 0];
    };
    const compare = (a, b) => {
        const first = rankValues(a);
        const second = rankValues(b);
        for (let index = 0; index < first.length; index++) {
            if (first[index] !== second[index]) return second[index] - first[index];
        }
        return 0;
    };
    const sorted = [...players].sort((a, b) => compare(a, b) || a.id - b.id);
    let place = 1;
    return sorted.map((player, index) => {
        if (index && compare(player, sorted[index - 1])) place = index + 1;
        return { id: player.id, place };
    });
}

// === Message validation ===

// Validate playback records from chat without trusting arbitrary object shapes
function cslValidMedia(value) {
    if (!value || !Number.isInteger(value.sample) || value.sample < 0 || value.sample > 100 || !cslValidMediaLinks(value)) return false;
    if (value.volume == null) return true;
    if (!Array.isArray(value.volume) || value.volume.length !== CSL_MEDIA_QUALITIES.length) return false;
    return CSL_MEDIA_QUALITIES.every(([, field], index) => {
        const level = value.volume[index];
        return level === null || (Boolean(value[field]) && cslValidFileVolume(level));
    });
}

// AMQ's equalizer uses finite negative decibel measurements
function cslValidFileVolume(level) {
    return Number.isFinite(level) && level < 0;
}

// Require at least one usable media link and reject unsafe optional qualities too
function cslValidMediaLinks(value) {
    const links = [value.audio, value.video480, value.video720];
    return links.some(link => typeof link === "string" && link !== "")
        && links.every(link => typeof link === "string" && (link === "" || cslMedia(link) !== ""));
}

// Check score snapshots independently from optional answer-result presentation fields
function cslValidPlayerState(players, config) {
    return players.every(player => {
        if (!Number.isInteger(player.score) || player.score < 0) return false;
        const maxScore = config.scoreType === 4 ? config.lives : config.totalSongs;
        if (!(player.score <= maxScore)) return false;
        if (!Number.isInteger(player.correctGuesses) || player.correctGuesses < 0 || !(player.correctGuesses <= config.totalSongs)) return false;
        if (!Number.isInteger(player.reviveScore) || player.reviveScore < 0 || player.reviveScore > 2) return false;
        if (typeof player.connected !== "boolean") return false;
        if (!Number.isInteger(player.activeFrom) || player.activeFrom < 1 || !(player.activeFrom <= config.totalSongs + 1)) return false;
        if (player.eliminated === null) return true;
        return Number.isInteger(player.eliminated) && player.eliminated >= 1 && player.eliminated <= config.totalSongs;
    });
}

// Validate settings before starting a host-announced session or restoring state
function cslValidConfig(value) {
    if (!value) return value;
    if (![1, 4].includes(value.scoreType)) return false;
    if (!Number.isInteger(value.lives) || value.lives < 1 || value.lives > 5) return false;
    if (!Number.isInteger(value.totalSongs) || value.totalSongs < 1 || value.totalSongs > CSL.maxRound) return false;
    if (!Number.isInteger(value.guessTime) || value.guessTime < 1 || value.guessTime > 99) return false;
    if (!Number.isInteger(value.extraGuessTime) || value.extraGuessTime < 0 || value.extraGuessTime > 15) return false;
    if (typeof value.fastSkip !== "boolean" || typeof value.fullSongRange !== "boolean") return false;
    return typeof value.quizId === "string" && value.quizId.length <= 64 && typeof value.startTime === "string";
}

// Validate authoritative state before sequence advancement or AMQ presentation
function cslValidControl(type, value, players, config, waiting = false) {
    if (type === CSL_MESSAGE.PAUSE) return typeof value.paused === "boolean";
    if (type === CSL_MESSAGE.CONNECTION) {
        return Number.isInteger(value.index) && value.index >= 0 && value.index < players.length
            && typeof value.connected === "boolean" && Number.isInteger(value.activeFrom)
            && value.activeFrom >= 1 && value.activeFrom <= config.totalSongs + 1;
    }
    if (type === CSL_MESSAGE.COLLECT) {
        return Array.isArray(value.commits) && value.commits.length === players.length
            && value.commits.every(revision => Number.isInteger(revision) && revision >= 0 && revision <= CSL.maxRevision);
    }
    if (type === CSL_MESSAGE.FINAL) return Boolean(cslUnpackPlaces(players, value.places));
    if (type !== CSL_MESSAGE.RESULT) return true;
    if (!Array.isArray(value.players) || value.players.length !== players.length) return false;
    if (new Set(value.players.map(player => player.id)).size !== players.length) return false;
    if (!cslValidPlayerState(value.players, config)) return false;
    const validResults = value.players.every(player => {
        if (!players.some(old => old.id === player.id && old.name === player.name)) return false;
        if (typeof player.correct !== "boolean" || typeof player.answer !== "string" || player.answer.length > 512) return false;
        return Number.isFinite(player.time) && player.time >= 0 && player.time <= config.guessTime + config.extraGuessTime;
    });
    return validResults && typeof value.finished === "boolean" && cslValidSong(value.song, !waiting);
}

// Require the normalized fields consumed by AMQ's song-info presentation
function cslValidSong(song, requireMedia = true) {
    if (!song) return song;
    const textFields = ["animeRomajiName", "animeEnglishName", "songName", "songArtist"];
    if (!textFields.every(key => typeof song[key] === "string")) return false;
    if (requireMedia && !cslValidMediaLinks(song)) return false;
    const listFields = ["altAnimeNames", "altAnimeNamesAnswers", "animeTags", "animeGenre"];
    if (!listFields.every(key => Array.isArray(song[key]) && song[key].every(value => typeof value === "string"))) return false;
    if (![1, 2, 3].includes(song.songType) || typeof song.animeType !== "string") return false;
    if (song.animeVintage !== null && typeof song.animeVintage !== "string") return false;
    if (song.songDifficulty === null) return true;
    return Number.isFinite(song.songDifficulty) && song.songDifficulty >= 0 && song.songDifficulty <= 100;
}

// === Song import and answer merging ===

// Keep imported text fields explicit instead of coercing arbitrary objects
function cslText(value) {
    return typeof value === "string" ? value.trim() : "";
}

// Normalize list-valued metadata while removing empty and duplicate strings
function cslStrings(value) {
    const values = Array.isArray(value) ? value : [value];
    const strings = values
        .filter(item => typeof item === "string")
        .map(item => item.trim())
        .filter(Boolean);
    return [...new Set(strings)];
}

// Accept numeric percentages and numeric strings, but no other coercions
function parseSongDifficulty(value) {
    const isNumber = typeof value === "number";
    const isString = typeof value === "string";
    if (!isNumber && !isString) return null;
    if (isString && value.trim() === "") return null;

    const difficulty = isNumber ? value : Number(value);
    if (!Number.isFinite(difficulty)) return null;
    if (difficulty < 0 || difficulty > 100) return null;
    return difficulty;
}

// Validate external anime/song identifiers without preserving object-shaped values
function cslId(value) {
    const number = Number(value);
    return Number.isSafeInteger(number) && number > 0 ? number : null;
}

// Normalize media links using the same HTTPS-only policy at every boundary
function cslMedia(value) {
    if (typeof value !== "string" || value.length > 2048) return "";
    value = value.trim();
    if (/^[\w-]+\.[\w]{3,4}$/.test(value)) return value;
    try {
        const url = new URL(value);
        return url.protocol === "https:" ? url.href : "";
    }
    catch {
        return "";
    }
}

// Identify repeated playlist appearances by unique ANN ID or normalized media
function cslRecordingKey(song) {
    if (song.annSongId) return `ann:${song.annSongId}`;
    return `media:${cslPlaylistMediaKey(song.audio || song.video720 || song.video480)}`;
}

// Match AMQ mirrors and bare filenames while preserving other hosts' full URLs
function cslPlaylistMediaKey(media) {
    if (!media.startsWith("https://")) return `amq:/${media}`;
    const url = new URL(media);
    return url.hostname === "animemusicquiz.com" || url.hostname.endsWith(".animemusicquiz.com") ? `amq:${url.pathname}` : media;
}

// Share anime answers across overlapping AMQ ID and song/artist matches
function mergeCslAnimeAnswers(songs) {
    const parents = songs.map((song, index) => index);
    // Resolve a group's representative without retaining long chains
    const findGroup = index => {
        while (parents[index] !== index) {
            parents[index] = parents[parents[index]];
            index = parents[index];
        }
        return index;
    };
    // Join overlapping matches so every song receives the whole group's answers
    const connectMatchingSongs = keyForSong => {
        const seen = new Map();
        songs.forEach((song, index) => {
            const key = keyForSong(song);
            if (key === null) return;
            const previous = seen.get(key);
            if (previous === undefined) seen.set(key, index);
            else parents[findGroup(index)] = findGroup(previous);
        });
    };
    // Group by optional AMQ song ID first, independently of unique ANN song IDs
    connectMatchingSongs(song => song.amqSongId || null);
    // Fall back to a complete song/artist pair without altering punctuation
    connectMatchingSongs(song => {
        if (!song.songName || !song.songArtist) return null;
        return JSON.stringify([song.songName.toLowerCase(), song.songArtist.toLowerCase()]);
    });
    const groupAnswers = new Map();
    songs.forEach((song, index) => {
        const group = findGroup(index);
        if (!groupAnswers.has(group)) groupAnswers.set(group, new Set());
        const titles = [song.animeRomajiName, song.animeEnglishName, ...song.altAnimeNames, ...song.altAnimeNamesAnswers];
        for (const title of titles) {
            if (title) groupAnswers.get(group).add(title);
        }
    });
    songs.forEach((song, index) => {
        cslSharedTitles.set(song, groupAnswers.get(findGroup(index)));
    });
    return songs;
}

// Identify the same recording in the same anime and song slot across lists
function cslAppearanceKey(song) {
    return JSON.stringify([
        cslRecordingKey(song),
        song.annId || song.malId || song.animeRomajiName,
        song.songType,
        song.songTypeNumber
    ]);
}

// Merge repeated anime appearances while retaining separate playlist occurrences
function mergeCslSongs(first, second) {
    const songsByAppearance = new Map();
    for (const song of [...first, ...second]) {
        const key = cslAppearanceKey(song);
        const existing = songsByAppearance.get(key);
        if (!existing) {
            // Only the top-level fields are replaced while merging duplicate appearances
            songsByAppearance.set(key, { ...song });
            continue;
        }
        existing.amqSongId ??= song.amqSongId;
        existing.songCategory ||= song.songCategory;
        existing.altAnimeNames = [...new Set([...existing.altAnimeNames, ...song.altAnimeNames])];
        existing.altAnimeNamesAnswers = [...new Set([...existing.altAnimeNamesAnswers, ...song.altAnimeNamesAnswers])];
    }
    return [...songsByAppearance.values()];
}

// Detect creator records that AMQ can resolve into hover information
function isArtistHoverInfo(info) {
    return Boolean(info && (info.artistId || info.groupId || info.memberArtists || info.memberGroups || info.memberInGroups?.length || info.altNames?.length));
}

// Join anisongdb artists/composers/arrangers[] names when songArtist/etc string fields are missing
function formatAnisongdbCreatorNames(entries) {
    if (!Array.isArray(entries) || !entries.length) return null;
    const names = entries.map((entry) => entry?.names?.[0]).filter(Boolean);
    return names.length ? names.join(" & ") : null;
}

// Convert a database creator into AMQ artist/group identifiers
function parseAnisongdbArtistEntry(entry) {
    // Anisongdb uses artists/composers/arrangers[] with { id, names, members }; AMQ uses artistId or groupId
    // Hover only supports one id; multi-artist songs use the first entry for hover and the full credit string for name
    if (!entry || entry.id == null) return null;
    const name = entry.names?.[0] ?? "";
    const hasMembers = Array.isArray(entry.members) && entry.members.length > 0;
    const info = {
        name,
        memberArtists: [],
        memberGroups: [],
        memberInGroups: [],
        altNames: []
    };
    if (hasMembers) {
        info.groupId = entry.id; // e.g. μ's with member seiyuu list
    }
    else {
        info.artistId = entry.id; // solo composer/arranger/artist
    }
    return info;
}

// Preserve structured creator credits across all supported import sources
function resolveCreatorInfo(song, infoKey, anisongdbKey, nameFallback) {
    // Prefer AMQ songInfo, then anisongdb array, else name-only (no hover)
    // Always prefer nameFallback for display: quiz UI shows artistInfo.name, and multi-artist
    // Anisongdb songs have a full songArtist string ("A & B") while artists[] are individuals
    const existing = song[infoKey] ?? song.songInfo?.[infoKey];
    if (isArtistHoverInfo(existing)) {
        return {
            name: nameFallback || existing.name || "",
            artistId: existing.artistId ?? null,
            groupId: existing.groupId ?? null,
            memberArtists: existing.memberArtists ?? [],
            memberGroups: existing.memberGroups ?? [],
            memberInGroups: existing.memberInGroups ?? [],
            altNames: existing.altNames ?? []
        };
    }
    const entries = song[anisongdbKey];
    const entry = Array.isArray(entries) ? entries[0] : entries;
    if (entry) {
        const parsed = parseAnisongdbArtistEntry(entry);
        if (parsed) {
            parsed.name = nameFallback || parsed.name;
            return parsed;
        }
    }
    return nameFallback ? { name: nameFallback } : null;
}

// Unwrap the supported export containers without changing format precedence
function cslSongRecords(data) {
    if (Array.isArray(data)) return data;
    if (!data || typeof data !== "object") throw new Error("Unrecognized song-list format");
    if (data.songs) return data.songs;
    if (data.songHistory) return Object.values(data.songHistory);
    throw new Error("Unrecognized song-list format");
}

// Normalize a list atomically and report records that cannot be played
function normalizeCslSongs(data) {
    const records = cslSongRecords(data);
    if (!Array.isArray(records)) throw new Error("Song list must contain an array");
    const songs = [];
    let skipped = 0;
    for (const record of records) {
        const song = normalizeCslSong(record);
        if (song) songs.push(song);
        else skipped++;
    }
    mergeCslAnimeAnswers(songs);
    const warnings = skipped ? [`Skipped ${skipped} records with missing or invalid titles, types, or media`] : [];
    return { songs, warnings };
}

// Resolve supported source fields before validating one playable song
function normalizeCslSong(song) {
    if (!song || typeof song !== "object" || Array.isArray(song)) return null;
    let animeRomajiName = song.animeRomajiName ?? song.animeJPName ?? song.songInfo?.animeNames?.romaji ?? song.anime?.romaji ?? song.animeRomaji ?? song.animeRom ?? "";
    let animeEnglishName = song.animeEnglishName ?? song.animeENName ?? song.songInfo?.animeNames?.english ?? song.anime?.english ?? song.animeEnglish ?? song.animeEng ?? "";
    let altAnimeNames = song.altAnimeNames ?? song.songInfo?.altAnimeNames ?? [].concat(animeRomajiName, animeEnglishName, song.animeAltName || []);
    let altAnimeNamesAnswers = song.altAnimeNamesAnswers ?? song.songInfo?.altAnimeNamesAnswers ?? [];

    let songArtist = song.songArtist ?? song.artist ?? song.songInfo?.artist ?? song.artistInfo?.name ?? formatAnisongdbCreatorNames(song.artists) ?? "";
    let artistInfo = resolveCreatorInfo(song, "artistInfo", "artists", songArtist);
    let songArranger = song.songArranger ?? song.arrangerInfo?.name ?? song.songInfo?.arrangerInfo?.name ?? formatAnisongdbCreatorNames(song.arrangers) ?? "";
    let arrangerInfo = resolveCreatorInfo(song, "arrangerInfo", "arrangers", songArranger);
    let songComposer = song.songComposer ?? song.composerInfo?.name ?? song.songInfo?.composerInfo?.name ?? formatAnisongdbCreatorNames(song.composers) ?? "";
    let composerInfo = resolveCreatorInfo(song, "composerInfo", "composers", songComposer);

    let songName = song.songName ?? song.name ?? song.songInfo?.songName ?? "";
    let songType = song.songType ?? song.type ?? song.songInfo?.type ?? null;
    let songTypeNumber = song.songTypeNumber ?? song.songInfo?.typeNumber ?? null;
    let songDifficulty = parseSongDifficulty(song.songDifficulty ?? song.difficulty ?? song.songInfo?.animeDifficulty);
    let dub = song.dub ?? song.isDub ?? song.songInfo?.dub ?? null;
    let rebroadcast = song.rebroadcast ?? song.isRebroadcast ?? song.songInfo?.rebroadcast ?? null;
    let startPoint = song.startPoint ?? song.startSample ?? null;

    let animeType = song.animeType ?? song.songInfo?.animeType ?? "";
    const rawVintage = song.animeVintage ?? song.vintage ?? song.songInfo?.vintage;
    const animeVintage = typeof rawVintage === "string"
        ? rawVintage
        : formatAnimeVintageText(parseAnimeVintage(rawVintage));
    let animeTags = song.animeTags ?? song.tags ?? song.songInfo?.animeTags ?? [];
    let animeGenre = song.animeGenre ?? song.genre ?? song.songInfo?.animeGenre ?? [];

    let annId = song.annId ?? song.siteIds?.annId ?? song.songInfo?.siteIds?.annId ?? null;
    let malId = song.malId ?? song.linked_ids?.myanimelist ?? song.siteIds?.malId ?? song.songInfo?.siteIds?.malId ?? null;
    let kitsuId = song.kitsuId ?? song.linked_ids?.kitsu ?? song.siteIds?.kitsuId ?? song.songInfo?.siteIds?.kitsuId ?? null;
    let aniListId = song.aniListId ?? song.linked_ids?.anilist ?? song.siteIds?.aniListId ?? song.songInfo?.siteIds?.aniListId ?? null;
    let annSongId = song.annSongId ?? song.songInfo?.annSongId ?? null;
    let amqSongId = song.amqSongId ?? song.songInfo?.amqSongId ?? null;

    let audio = song.audio ?? song.videoUrl ?? song.urls?.catbox?.[0] ?? song.songInfo?.videoTargetMap?.catbox?.[0] ?? song.songInfo?.urlMap?.catbox?.[0] ?? song.LinkMp3 ?? "";
    let video480 = song.video480 ?? song.MQ ?? song.videoUrl ?? song.urls?.catbox?.[480] ?? song.songInfo?.videoTargetMap?.catbox?.[480] ?? song.songInfo?.urlMap?.catbox?.[480] ?? "";
    let video720 = song.video720 ?? song.HQ ?? song.videoUrl ?? song.urls?.catbox?.[720] ?? song.songInfo?.videoTargetMap?.catbox?.[720] ?? song.songInfo?.urlMap?.catbox?.[720] ?? song.LinkVideo ?? "";

    let correctGuess = song.correctGuess ?? null;
    let incorrectGuess = song.incorrectGuess ?? song.wrongGuess ?? null;

    if (correctGuess === null && typeof song.correct === "boolean") { // Joseph script check
        correctGuess = song.correct;
        incorrectGuess = !song.correct;
    }
    if (typeof songType === "string") { // Convert songtype string to amq integers
        songType = songType.trim().toUpperCase();
        if (songType.startsWith("O")) {
            songTypeNumber = parseInt(songType.match(/\d+/)?.[0]) || null;
            songType = 1;
        }
        else if (songType.startsWith("E")) {
            songTypeNumber = parseInt(songType.match(/\d+/)?.[0]) || null;
            songType = 2;
        }
        else if (songType.startsWith("I")) {
            songTypeNumber = null;
            songType = 3;
        }
    }

    animeRomajiName = cslText(animeRomajiName);
    animeEnglishName = cslText(animeEnglishName);
    songName = cslText(songName);
    songArtist = cslText(songArtist);
    songArranger = cslText(songArranger);
    songComposer = cslText(songComposer);
    animeType = cslText(animeType);
    altAnimeNames = [...new Set([...cslStrings(altAnimeNames), animeRomajiName, animeEnglishName].filter(Boolean))];
    altAnimeNamesAnswers = cslStrings(altAnimeNamesAnswers);
    animeTags = cslStrings(animeTags);
    animeGenre = cslStrings(animeGenre);
    audio = cslMedia(audio);
    video480 = cslMedia(video480);
    video720 = cslMedia(video720);
    songType = Number(songType);
    songTypeNumber = Number.isInteger(Number(songTypeNumber)) && Number(songTypeNumber) > 0 ? Number(songTypeNumber) : null;
    if (!(audio || video480 || video720) || ![1, 2, 3].includes(songType) || !altAnimeNames.length) return null;
    return {
        animeRomajiName,
        animeEnglishName,
        altAnimeNames,
        altAnimeNamesAnswers,
        songArtist,
        artistInfo,
        songArranger,
        arrangerInfo,
        songComposer,
        composerInfo,
        songName,
        songType,
        songTypeNumber,
        songDifficulty,
        songCategory: cslText(song.songCategory ?? song.songInfo?.songCategory),
        animeType,
        animeVintage,
        annId: cslId(annId),
        malId: cslId(malId),
        kitsuId: cslId(kitsuId),
        aniListId: cslId(aniListId),
        animeTags,
        animeGenre,
        rebroadcast: rebroadcast === true,
        dub: dub === true,
        startPoint,
        annSongId: cslId(annSongId),
        amqSongId: cslId(amqSongId),
        audio,
        video480,
        video720,
        correctGuess: typeof correctGuess === "boolean" ? correctGuess : null,
        incorrectGuess: typeof incorrectGuess === "boolean" ? incorrectGuess : null
    };
}

// === AMQ presentation and room integration ===

// Dispatch synthetic AMQ events with the same isolation as the native socket
function fireListener(type, data) {
    for (const listener of [...(socket.listners[type] || [])]) {
        try {
            listener.fire(data);
        }
        catch (error) {
            console.error(`CSL: ${type} listener failed`, error);
        }
    }
}

// Escape untrusted warning details before AMQ inserts them into system-chat HTML
function sendSystemMessage(message) {
    if (gameChat.open) gameChat.systemMessage(escapeHtml(`CSL: ${message}`));
    else console.warn(`CSL: ${message}`);
}

// Protect native HTML renderers while leaving stored names and answers untouched
function installCslTextRendering() {
    const buildArtist = ArtistHover.prototype.build;
    // Escape the hover heading without changing the raw name used for artist searches
    ArtistHover.prototype.build = function (artist, delay, searchCallback) {
        const name = escapeHtml(cslText(artist.name));
        const search = searchCallback ? query => searchCallback(query === name ? artist.name : query) : searchCallback;
        return buildArtist.call(this, { ...artist, name }, delay, search);
    };
    const buildArtistMap = ArtistHoverMapSetup.prototype.build;
    // Escape the loading heading before native artist information has arrived
    ArtistHoverMapSetup.prototype.build = function (artist, delay, searchCallback) {
        return buildArtistMap.call(this, { ...artist, name: escapeHtml(cslText(artist.name)) }, delay, searchCallback);
    };
    // Create member labels as text and retain raw metadata for their nested hovers
    const createMemberEntry = function (member, typeLetter, delay, searchCallback) {
        const typeKey = typeLetter === "G" ? "artist_hover.group.shorthand" : "artist_hover.artist.shorthand";
        const entry = $(format(this.MEMBER_ENTRY, typeKey, ""));
        const trigger = entry.find(".aicMemberName").text(cslText(member.name));
        if (this instanceof ArtistHoverMapSetup) {
            new ArtistHoverMapSetup(member, trigger, delay, this.$body, searchCallback, this.artistMap, this.groupMap);
        }
        else new ArtistHover(member, trigger, delay, this.$body, searchCallback);
        return entry;
    };
    ArtistHover.prototype.createMemberEntry = createMemberEntry;
    ArtistHoverMapSetup.prototype.createMemberEntry = createMemberEntry;
    const historyNames = SongHistoryInfoWindow.prototype.createAnimeNameList;
    // Escape history labels only at the native HTML-list rendering boundary
    SongHistoryInfoWindow.prototype.createAnimeNameList = function (altNames, altAnswers) {
        return historyNames.call(this, altNames, altAnswers).map(escapeHtml);
    };
}

// Allow CSL only in normal rooms, with native quizzes excluded from discovery
function cslSupportedRoom() {
    if (quiz.inQuiz && (!quiz.cslActive || !["Solo", "Standard"].includes(quiz.gameMode))) return false;
    return (lobby.inLobby || quiz.inQuiz) && ["Solo", "Multiplayer"].includes(lobby.settings.gameMode);
}

// Rebuild AMQ's autocomplete index and cancel searches using the previous names
function rebuildCslAutocomplete(names) {
    if (autocompleteInput) {
        autocompleteInput.hide();
        autocompleteInput.destroy();
    }
    autocompleteInput = new AmqAwesomeplete(document.querySelector("#cslgNewAnswerInput"), { list: names }, true);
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

// Refresh the editor after AMQ changes its catalog
function refreshCslAutocomplete() {
    const names = autoCompleteController.list;
    if (autocompleteInput?.options.list === names) return;
    rebuildCslAutocomplete(names);
    editor.refresh("cslgAnswer");
}

// Build the editor markup before binding its controls
function createCslSettingsModal() {
    $("#lobbyPage .topMenuBar").append(`<div id="lnCustomSongListButton" class="clickAble topMenuButton topMenuMediumButton"><h3>CSL</h3></div>`);
    $("#lnCustomSongListButton").on("click", openSettingsModal);
    $("#gameContainer").append($(/*html*/`
        <div class="modal fade tab-modal" id="cslgSettingsModal" tabindex="-1" role="dialog">
            <div class="modal-dialog" role="document">
                <div class="modal-content">
                    <div class="modal-header">
                        <button type="button" class="close" data-dismiss="modal">
                            <span aria-hidden="true">×</span>
                        </button>
                        <h4 class="modal-title">Custom Song List Game</h4>
                        <div id="cslgTabContainer" class="tabContainer">
                            <button type="button" id="cslgSongListTab" class="tab clickAble selected" data-tab="cslgSongList">
                                <span>Song List</span>
                            </button>
                            <button type="button" id="cslgQuizSettingsTab" class="tab clickAble" data-tab="cslgQuizSettings">
                                <span>Settings</span>
                            </button>
                            <button type="button" id="cslgMergeTab" class="tab clickAble" data-tab="cslgMerge">
                                <span>Merge <small id="cslgMergeBadge"></small></span>
                            </button>
                            <button type="button" id="cslgAnswerTab" class="tab clickAble" data-tab="cslgAnswer">
                                <span>Answers</span>
                            </button>
                            <button type="button" id="cslgHotkeyTab" class="tab clickAble" data-tab="cslgHotkey">
                                <span>Hotkey</span>
                            </button>
                            <button type="button" id="cslgListImportTab" class="tab clickAble" data-tab="cslgListImport">
                                <span>List Import</span>
                            </button>
                            <button type="button" id="cslgInfoTab" class="tab clickAble" data-tab="cslgInfo">
                                <span><i class="fa fa-info-circle" aria-hidden="true"></i></span>
                            </button>
                        </div>
                    </div>
                    <div class="modal-body">
                        <div id="cslgSongListContainer" class="tabSection" data-tab="cslgSongList">
                            <div class="cslgSettingsPanel">
                                <div class="cslgToolbar" id="cslgSongListTopRow">
                                    <select id="cslgSongListModeSelect" title="Song list mode">
                                        <option value="Anisongdb">AnisongDB</option>
                                        <option>Load File</option>
                                        <option>Previous Game</option>
                                        <option>Filter List</option>
                                    </select>
                                    <div id="cslgAnisongdbSearchRow" class="cslgSourceRow">
                                        <div class="cslgInputGroup">
                                            <select id="cslgAnisongdbModeSelect" class="form-control"></select>
                                            <input id="cslgAnisongdbQueryInput" placeholder="Search AnisongDB" class="form-control" type="text">
                                            <button id="cslgAnisongdbSearchButton" class="btn btn-primary" type="button" title="Search AnisongDB"><i class="fa fa-search" aria-hidden="true"></i><span> Search</span></button>
                                        </div>
                                        <button id="cslgAnisongdbToggleFiltersButton" class="cslgFlat" type="button"><i class="fa fa-sliders" aria-hidden="true"></i> Filters</button>
                                    </div>
                                    <div id="cslgFileUploadRow" class="cslgSourceRow">
                                        <label for="cslgFileUploadInput" class="btn btn-default"><i class="fa fa-folder-open" aria-hidden="true"></i> Choose JSON file</label>
                                        <input id="cslgFileUploadInput" type="file" accept=".json" hidden>
                                        <small>AMQ, AnisongDB or a saved song list</small>
                                    </div>
                                    <div id="cslgPreviousGameRow" class="cslgSourceRow">
                                        <div class="cslgInputGroup">
                                            <select id="cslgPreviousGameSelect" class="form-control"></select>
                                            <button id="cslgPreviousGameLoadButton" class="btn btn-primary" type="button">Load</button>
                                        </div>
                                    </div>
                                    <div id="cslgFilterListRow" class="cslgSourceRow">
                                        <div class="cslgInputGroup">
                                            <select id="cslgFilterModeSelect" class="form-control"><option>Keep</option><option>Remove</option></select>
                                            <select id="cslgFilterKeySelect" class="form-control">
                                                <option>Anime</option><option>Artist</option><option>Song Name</option>
                                                <option>Song Type</option><option>Anime Type</option><option>Difficulty</option>
                                                <option>Vintage</option><option>Rebroadcast</option><option>Dub</option>
                                                <option>Correct</option><option>Incorrect</option>
                                            </select>
                                        </div>
                                        <div class="cslgInputGroup">
                                            <input id="cslgFilterListInput" placeholder="Filter value" class="form-control" type="text">
                                            <input id="cslgFilterListMatchCaseCheckbox" type="checkbox" class="form-control" title="Case sensitive (off)">
                                            <button id="cslgFilterListApplyButton" class="btn btn-primary" type="button">Apply</button>
                                        </div>
                                    </div>
                                </div>
                                <div id="cslgAnisongdbFilterOptions" style="display: none;">
                                    <div class="cslgFormRow">
                                        <div class="cslgRowTitle">Matching</div>
                                        <div class="cslgCheckGroup">
                                            <label class="cslgCheckbox"><input id="cslgAnisongdbPartialMatchCheckbox" type="checkbox" checked> Partial match</label>
                                            <label class="cslgCheckbox"><input id="cslgAnisongdbMatchCaseCheckbox" type="checkbox"> Match case</label>
                                            <label class="cslgCheckbox"><input id="cslgAnisongdbIgnoreDuplicatesCheckbox" type="checkbox"> Ignore duplicates</label>
                                        </div>
                                    </div>
                                    <div class="cslgFormRow">
                                        <div class="cslgRowTitle">Song types</div>
                                        <div class="cslgCheckGroup">
                                            <label class="cslgCheckbox"><input id="cslgAnisongdbOpeningCheckbox" type="checkbox" checked> OP</label>
                                            <label class="cslgCheckbox"><input id="cslgAnisongdbEndingCheckbox" type="checkbox" checked> ED</label>
                                            <label class="cslgCheckbox"><input id="cslgAnisongdbInsertCheckbox" type="checkbox" checked> IN</label>
                                        </div>
                                    </div>
                                    <div class="cslgFormRow">
                                        <div class="cslgRowTitle">Broadcasts</div>
                                        <div class="cslgCheckGroup">
                                            <label class="cslgCheckbox"><input id="cslgAnisongdbNormalCheckbox" type="checkbox" checked> Normal</label>
                                            <label class="cslgCheckbox"><input id="cslgAnisongdbDubCheckbox" type="checkbox" checked> Dubs</label>
                                            <label class="cslgCheckbox"><input id="cslgAnisongdbRebroadcastCheckbox" type="checkbox" checked> Rebroadcasts</label>
                                        </div>
                                    </div>
                                    <div class="cslgFormRow">
                                        <div class="cslgRowTitle">Performance</div>
                                        <div class="cslgCheckGroup">
                                            <label class="cslgCheckbox"><input id="cslgAnisongdbStandardCheckbox" type="checkbox" checked> Standard</label>
                                            <label class="cslgCheckbox"><input id="cslgAnisongdbCharacterCheckbox" type="checkbox" checked> Character</label>
                                            <label class="cslgCheckbox"><input id="cslgAnisongdbChantingCheckbox" type="checkbox" checked> Chanting</label>
                                            <label class="cslgCheckbox"><input id="cslgAnisongdbInstrumentalCheckbox" type="checkbox" checked> Instrumental</label>
                                        </div>
                                    </div>
                                    <div class="cslgFormRow">
                                        <div class="cslgRowTitle">Anime types</div>
                                        <div id="cslgAnisongdbAnimeTypes" class="cslgCheckGroup">
                                            <label class="cslgCheckbox"><input type="checkbox" value="tv" checked> TV</label>
                                            <label class="cslgCheckbox"><input type="checkbox" value="movie" checked> Movie</label>
                                            <label class="cslgCheckbox"><input type="checkbox" value="ova" checked> OVA</label>
                                            <label class="cslgCheckbox"><input type="checkbox" value="ona" checked> ONA</label>
                                            <label class="cslgCheckbox"><input type="checkbox" value="special" checked> Special</label>
                                            <label class="cslgCheckbox" title="Includes Doujin and any unlisted or missing anime type"><input type="checkbox" value="other" checked> Other</label>
                                        </div>
                                    </div>
                                    <div class="cslgFormRow">
                                        <div class="cslgRowTitle">Credits</div>
                                        <div class="cslgCreatorFilters">
                                            <label class="cslgCheckbox"><input id="cslgAnisongdbArrangementCheckbox" type="checkbox" checked> Arrangements</label>
                                            <label class="cslgLimitField"><span>Max other people</span><input id="cslgAnisongdbMaxOtherPeopleInput" class="form-control input-sm" type="text" inputmode="numeric" maxlength="2"></label>
                                            <label class="cslgLimitField"><span>Min group members</span><input id="cslgAnisongdbMinGroupMembersInput" class="form-control input-sm" type="text" inputmode="numeric" maxlength="2"></label>
                                        </div>
                                    </div>
                                </div>
                            </div>
                            <div class="cslgSettingsPanel cslgPlaylistPanel">
                                <h4>
                                    <i class="fa fa-fw fa-music" aria-hidden="true"></i>
                                    <span id="cslgSongListCount">0 songs</span>
                                    <button id="cslgSongListMergeAllButton" class="cslgFlat cslgPush" type="button" title="Add all songs to the merged list"><i class="fa fa-plus" aria-hidden="true"></i> Merge</button>
                                    <button id="cslgClearSongListButton" class="cslgFlat cslgClear" type="button" title="Clear the current song list"><i class="fa fa-trash" aria-hidden="true"></i> Clear</button>
                                </h4>
                                <div id="cslgSongListWarning"></div>
                                <table id="cslgSongListTable" class="cslgPlaylistTable">
                                    <thead></thead>
                                    <tbody></tbody>
                                </table>
                                <p>No songs loaded.</p>
                            </div>
                        </div>
                        <div id="cslgQuizSettingsContainer" class="tabSection" data-tab="cslgQuizSettings">
                            <div class="cslgSettingsPanel">
                                <h4><i class="fa fa-fw fa-clock-o" aria-hidden="true"></i> Quiz setup</h4>
                                <div class="cslgFields">
                                    <label class="cslgField">
                                        <span>Songs</span><input class="form-control input-sm" id="cslgQuizSongCountInput" type="number" min="1">
                                    </label>
                                    <label class="cslgField">
                                        <span>Scoring</span>
                                        <select class="form-control input-sm" id="cslgQuizScoringSelect">
                                            <option value="1">Count</option>
                                            <option value="4">Lives</option>
                                        </select>
                                    </label>
                                    <label id="cslgQuizStartingLivesLabel" class="cslgField" style="display: none;">
                                        <span>Starting lives</span>
                                        <select class="form-control input-sm" id="cslgQuizStartingLivesInput">
                                            <option value="1">1</option>
                                            <option value="2">2</option>
                                            <option value="3" selected>3</option>
                                            <option value="4">4</option>
                                            <option value="5">5</option>
                                        </select>
                                    </label>
                                    <label class="cslgField">
                                        <span>Guess time (s)</span><input class="form-control input-sm" id="cslgQuizGuessTimeInput" type="number" min="1" max="99">
                                    </label>
                                    <label class="cslgField">
                                        <span>Extra time (s)</span><input class="form-control input-sm" id="cslgQuizExtraGuessTimeInput" type="number" min="0" max="15">
                                    </label>
                                </div>
                                <div class="cslgFields">
                                    <label class="cslgField">
                                        <span>Song order</span>
                                        <select class="form-control input-sm" id="cslgSongOrderSelect">
                                            <option value="random">Random</option>
                                            <option value="ascending">Ascending</option>
                                            <option value="descending">Descending</option>
                                        </select>
                                    </label>
                                    <label class="cslgField"><span>Sample point (%)</span><input class="form-control input-sm" id="cslgQuizSampleRangeInput" type="text"></label>
                                    <label class="cslgCheckbox"><input id="cslgSettingsFastSkipCheckbox" type="checkbox"> Fast skip</label>
                                    <label class="cslgCheckbox"><input id="cslgSettingsFullSongRangeCheckbox" type="checkbox"> Full song range</label>
                                </div>
                            </div>
                            <div class="cslgSettingsPanel">
                                <h4><i class="fa fa-fw fa-filter" aria-hidden="true"></i> Song filters <small id="cslgMatchCount"></small></h4>
                                <div class="cslgFormRow">
                                    <div class="cslgRowTitle">Song types</div>
                                    <div class="cslgCheckGroup">
                                        <label class="cslgCheckbox"><input id="cslgSettingsOpeningCheckbox" type="checkbox" checked> OP</label>
                                        <label class="cslgCheckbox"><input id="cslgSettingsEndingCheckbox" type="checkbox" checked> ED</label>
                                        <label class="cslgCheckbox"><input id="cslgSettingsInsertCheckbox" type="checkbox" checked> IN</label>
                                    </div>
                                </div>
                                <div class="cslgFormRow">
                                    <div class="cslgRowTitle">Broadcast</div>
                                    <div class="cslgCheckGroup">
                                        <label class="cslgCheckbox"><input id="cslgSettingsDubCheckbox" type="checkbox" checked> Dubs</label>
                                        <label class="cslgCheckbox"><input id="cslgSettingsRebroadcastCheckbox" type="checkbox" checked> Rebroadcasts</label>
                                    </div>
                                </div>
                                <div class="cslgFormRow">
                                    <div class="cslgRowTitle">Performance</div>
                                    <div class="cslgCheckGroup">
                                        <label class="cslgCheckbox" title="Includes uncategorized songs"><input id="cslgSettingsStandardCheckbox" type="checkbox" checked> Standard</label>
                                        <label class="cslgCheckbox"><input id="cslgSettingsCharacterCheckbox" type="checkbox" checked> Character</label>
                                        <label class="cslgCheckbox"><input id="cslgSettingsChantingCheckbox" type="checkbox" checked> Chanting</label>
                                        <label class="cslgCheckbox"><input id="cslgSettingsInstrumentalCheckbox" type="checkbox" checked> Instrumental</label>
                                    </div>
                                </div>
                                <div class="cslgFormRow">
                                    <div class="cslgRowTitle">Anime types</div>
                                    <div class="cslgCheckGroup">
                                        <label class="cslgCheckbox"><input id="cslgSettingsTvCheckbox" type="checkbox" checked> TV</label>
                                        <label class="cslgCheckbox"><input id="cslgSettingsMovieCheckbox" type="checkbox" checked> Movie</label>
                                        <label class="cslgCheckbox"><input id="cslgSettingsOvaCheckbox" type="checkbox" checked> OVA</label>
                                        <label class="cslgCheckbox"><input id="cslgSettingsOnaCheckbox" type="checkbox" checked> ONA</label>
                                        <label class="cslgCheckbox"><input id="cslgSettingsSpecialCheckbox" type="checkbox" checked> Special</label>
                                        <label class="cslgCheckbox" title="Includes Doujin and any unlisted or missing anime type"><input id="cslgSettingsOtherCheckbox" type="checkbox" checked> Other</label>
                                    </div>
                                </div>
                                <div class="cslgFormRow">
                                    <div class="cslgRowTitle">Past guesses</div>
                                    <div class="cslgCheckGroup">
                                        <label class="cslgCheckbox"><input id="cslgSettingsCorrectGuessCheckbox" type="checkbox" checked> Correct</label>
                                        <label class="cslgCheckbox"><input id="cslgSettingsIncorrectGuessCheckbox" type="checkbox" checked> Wrong</label>
                                    </div>
                                </div>
                                <label class="cslgFormRow">
                                    <span class="cslgRowTitle">Difficulty (%)</span>
                                    <input class="form-control input-sm" id="cslgQuizDifficultyRangeInput" type="text">
                                </label>
                            </div>
                        </div>
                        <div id="cslgAnswerContainer" class="tabSection" data-tab="cslgAnswer">
                            <div class="cslgSettingsPanel" id="cslgAnswerEditor">
                                <h4><i class="fa fa-fw fa-exchange" aria-hidden="true"></i> Answer replacements <small id="cslgAnswerStatus">No list loaded</small></h4>
                                <div class="progress" id="cslgAnswerProgress"><div class="progress-bar progress-bar-success"></div></div>
                                <div class="cslgToolbar">
                                    <label class="cslgField"><span>Imported title</span><input id="cslgOldAnswerInput" class="form-control input-sm" type="text" placeholder="Choose a row or enter a title"></label>
                                    <i class="fa fa-arrow-right" aria-hidden="true"></i>
                                    <label class="cslgField"><span>Accepted answer</span><input id="cslgNewAnswerInput" class="form-control input-sm" type="text" placeholder="Search AMQ autocomplete"></label>
                                    <button id="cslgApplyAnswerReplacementButton" class="btn btn-primary btn-sm" type="button">Apply</button>
                                </div>
                            </div>
                            <div class="cslgSettingsPanel" id="cslgAnswerResults">
                                <h4><i class="fa fa-fw fa-list-ul" aria-hidden="true"></i> Imported titles <small id="cslgAnswerReview"></small></h4>
                                <div class="cslgAnswerScroll">
                                    <table id="cslgAnswerTable">
                                        <thead>
                                            <tr>
                                                <th class="oldName">Imported title</th>
                                                <th class="newName">Accepted answer</th>
                                                <th class="edit"></th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                            <small class="cslgHint">Select a row to edit it. Apply an empty answer to clear its replacement.</small>
                        </div>
                        <div id="cslgMergeContainer" class="tabSection" data-tab="cslgMerge">
                            <div class="cslgSettingsPanel" id="cslgMergeActions">
                                <div class="cslgActions">
                                    <i class="fa fa-fw fa-music" aria-hidden="true"></i>
                                    <strong id="cslgMergeCurrentCount">0 current songs</strong>
                                    <button id="cslgMergeCurrentListButton" class="btn btn-default btn-sm cslgPush" type="button"><i class="fa fa-plus" aria-hidden="true"></i> Merge current list</button>
                                </div>
                                <div class="cslgActions">
                                    <i class="fa fa-fw fa-list" aria-hidden="true"></i>
                                    <strong id="cslgMergeTotalCount">0 merged songs</strong>
                                    <button id="cslgUseMergedListButton" class="btn btn-primary btn-sm cslgPush" type="button">Use merged list <i class="fa fa-arrow-right" aria-hidden="true"></i></button>
                                </div>
                            </div>
                            <div class="cslgSettingsPanel cslgPlaylistPanel">
                                <h4>
                                    <i class="fa fa-fw fa-list-ol" aria-hidden="true"></i> Merged list
                                    <button id="cslgMergeDownloadButton" class="cslgFlat cslgPush" type="button" title="Download merged list"><i class="fa fa-download" aria-hidden="true"></i> JSON</button>
                                    <button id="cslgMergeClearButton" class="cslgFlat cslgClear" type="button"><i class="fa fa-trash" aria-hidden="true"></i> Clear</button>
                                </h4>
                                <table id="cslgMergedSongListTable" class="cslgPlaylistTable">
                                    <thead></thead>
                                    <tbody></tbody>
                                </table>
                                <p>Add songs from the Song List tab.</p>
                            </div>
                        </div>
                        <div id="cslgHotkeyContainer" class="tabSection" data-tab="cslgHotkey">
                            <div class="cslgSettingsColumns">
                                <div class="cslgSettingsStack">
                                    <div class="cslgSettingsPanel">
                                        <h4><i class="fa fa-fw fa-gamepad" aria-hidden="true"></i> Quiz</h4>
                                        <table><tbody id="cslgQuizHotkeys"></tbody></table>
                                    </div>
                                    <div class="cslgSettingsPanel">
                                        <h4><i class="fa fa-fw fa-music" aria-hidden="true"></i> Song list</h4>
                                        <table><tbody id="cslgListHotkeys"></tbody></table>
                                    </div>
                                </div>
                                <div class="cslgSettingsPanel">
                                    <h4><i class="fa fa-fw fa-link" aria-hidden="true"></i> Merge</h4>
                                    <table><tbody id="cslgMergeHotkeys"></tbody></table>
                                </div>
                            </div>
                            <small class="cslgHint">Select a shortcut and press the new keys. Esc cancels recording. Delete or Backspace clears the shortcut.</small>
                        </div>
                        <div id="cslgListImportContainer" class="tabSection" data-tab="cslgListImport">
                            <div class="cslgSettingsPanel">
                                <h4><i class="fa fa-fw fa-book" aria-hidden="true"></i> Import an anime list</h4>
                                <div class="cslgToolbar">
                                    <select id="cslgListImportSourceSelect" class="form-control input-sm"><option value="myanimelist">MyAnimeList</option><option value="anilist">AniList</option></select>
                                    <input id="cslgListImportUsernameInput" class="form-control input-sm" type="text" placeholder="Username">
                                    <button id="cslgListImportStartButton" class="btn btn-primary btn-sm" type="button"><i class="fa fa-download" aria-hidden="true"></i> Import</button>
                                </div>
                                <div class="cslgFormRow">
                                    <div class="cslgRowTitle">List status</div>
                                    <div class="cslgCheckGroup">
                                        <label class="cslgCheckbox"><input id="cslgListImportWatchingCheckbox" type="checkbox" checked> Watching</label>
                                        <label class="cslgCheckbox"><input id="cslgListImportCompletedCheckbox" type="checkbox" checked> Completed</label>
                                        <label class="cslgCheckbox"><input id="cslgListImportOnHoldCheckbox" type="checkbox" checked> On hold</label>
                                        <label class="cslgCheckbox"><input id="cslgListImportDroppedCheckbox" type="checkbox" checked> Dropped</label>
                                        <label class="cslgCheckbox"><input id="cslgListImportPlanningCheckbox" type="checkbox" checked> Planning</label>
                                    </div>
                                </div>
                                <div id="cslgMalHint" class="cslgSettingsPanelRow">
                                    MyAnimeList needs a client ID.
                                    <button id="cslgImportInfoButton" class="cslgFlat" type="button">Open Info <i class="fa fa-arrow-right" aria-hidden="true"></i></button>
                                </div>
                            </div>
                            <div class="cslgSettingsPanel">
                                <h4><i class="fa fa-fw fa-list-ul" aria-hidden="true"></i> Import results <small id="cslgImportAccount"></small></h4>
                                <div class="cslgSettingsPanelRow">
                                    <div>
                                        <strong id="cslgListImportStatus">No list imported</strong>
                                        <small id="cslgImportAnimeCount"></small>
                                    </div>
                                    <div id="cslgListImportActionContainer" class="cslgActions" style="display: none;">
                                        <button id="cslgListImportUseButton" class="btn btn-primary btn-sm" type="button">Use as song list</button>
                                        <button id="cslgListImportMergeButton" class="btn btn-default btn-sm" type="button"><i class="fa fa-plus" aria-hidden="true"></i> Add to merged</button>
                                        <button id="cslgListImportDownloadButton" class="btn btn-default btn-sm" type="button"><i class="fa fa-download" aria-hidden="true"></i> JSON</button>
                                    </div>
                                </div>
                            </div>
                        </div>
                        <div id="cslgInfoContainer" class="tabSection" data-tab="cslgInfo">
                            <div class="cslgSettingsPanel cslgInfoIdentity">
                                <i class="fa fa-music" aria-hidden="true"></i>
                                <div>
                                    <strong>Custom Song List Game</strong>
                                    <small>By kempanator · v${GM_info.script.version}</small>
                                </div>
                                <div class="cslgInfoLinks">
                                    <a href="https://github.com/kempanator/amq-scripts/blob/main/amqCustomSongListGame.user.js" target="_blank" rel="noopener"><i class="fa fa-github" aria-hidden="true"></i> GitHub</a>
                                    <a href="https://github.com/kempanator/amq-scripts/raw/main/amqCustomSongListGame.user.js" target="_blank" rel="noopener"><i class="fa fa-download" aria-hidden="true"></i> Install</a>
                                </div>
                            </div>
                            <div class="cslgSettingsColumns">
                                <div class="cslgSettingsPanel">
                                    <h4><i class="fa fa-fw fa-users" aria-hidden="true"></i> Lobby checks <small>Host only</small></h4>
                                    <p>Choose a check. Everyone running CSL replies automatically in lobby chat.</p>
                                    <div class="cslgSettingsPanelRow">
                                        <div>Script version<small>Compare players’ CSL versions.</small></div>
                                        <button id="cslgPromptAllVersionButton" class="btn btn-default btn-sm" type="button">Check</button>
                                    </div>
                                    <div class="cslgSettingsPanelRow">
                                        <div>Autocomplete<small>Check who has loaded AMQ’s title list.</small></div>
                                        <button id="cslgPromptAllAutocompleteButton" class="btn btn-default btn-sm" type="button">Check</button>
                                    </div>
                                    <div class="cslgSettingsPanelRow">
                                        <div>Chat visibility<small>Find out who sees CSL commands.</small></div>
                                        <button id="cslgPromptAllMessagesButton" class="btn btn-default btn-sm" type="button">Check</button>
                                    </div>
                                </div>
                                <div class="cslgSettingsPanel">
                                    <h4><i class="fa fa-fw fa-sliders" aria-hidden="true"></i> Preferences</h4>
                                    <label class="cslgSettingsPanelRow">
                                        Show CSL messages in my chat
                                        <input id="cslgShowCslMessagesCheckbox" class="cslgSwitch" type="checkbox">
                                    </label>
                                    <label class="cslgInfoField">
                                        <span>MyAnimeList client ID<small>Used for MAL list imports</small></span>
                                        <input id="cslgMalClientIdInput" class="form-control input-sm" type="text" placeholder="MAL client ID" autocomplete="off">
                                    </label>
                                    <div class="cslgInfoField">
                                        <label for="cslgLobbyButtonOffsetInput">Lobby button position<small>CSS right offset</small></label>
                                        <div class="cslgActions">
                                            <input id="cslgLobbyButtonOffsetInput" class="form-control input-sm" type="text" spellcheck="false">
                                            <button id="cslgResetLobbyButtonOffsetButton" class="btn btn-default btn-sm" type="button">Reset</button>
                                            <button id="cslgSaveLobbyButtonOffsetButton" class="btn btn-primary btn-sm" type="button">Save</button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                    <div class="modal-footer">
                        <strong id="cslgQuizSummary"></strong>
                        <button id="cslgStartButton" class="btn btn-primary"><i class="fa fa-play" aria-hidden="true"></i> Start CSL Quiz</button>
                    </div>
                </div>
            </div>
        </div>
    `));
}

// Connect the modal tabs and each editor panel's controls
function bindWindowControls() {
    $("#cslgSettingsModal")
        .on("shown.bs.modal", () => {
            editor.refresh();
            editor.updateCounts();
        })
        .on("hide.bs.modal", closeCslMediaPopover);
    $("#cslgTabContainer").on("click", ".tab[data-tab]", event => {
        switchTab(event.currentTarget.dataset.tab);
    });
    switchTab("cslgSongList");
    bindSongSearchControls();
    bindSongListToolbarControls();
    bindQuizSettingsControls();
    bindMergedSongListControls();
    bindAnimeListImportControls();
    bindSongListTableControls();
    bindAnswerReplacementControls();
}

// Keep the stored order and the independently sortable rows of one playlist together
class CslPlaylist {
    songs = [];
    view = this.songs;
    sort = { column: null, ascending: true };

    constructor(tab, selector) {
        this.tab = tab;
        this.selector = selector;
    }

    replace(songs, resetSort = false) {
        this.songs = songs;
        this.view = songs;
        if (resetSort) this.sortBy(null);
    }

    sortBy(column) {
        this.sort.ascending = column === null || column !== this.sort.column || !this.sort.ascending;
        this.sort.column = column;
    }

    prepareView(language) {
        if (!this.sort.column) return;
        this.view = [...this.songs];
        sortCslSongListView(this.view, language, this.sort);
    }

    // A manual move commits the visible order and clears this table's sort
    move(from, target) {
        this.view.splice(target, 0, this.view.splice(from, 1)[0]);
        this.replace(this.view, true);
    }

    remove(index) {
        const [song] = this.view.splice(index, 1);
        if (this.view !== this.songs) this.songs.splice(this.songs.indexOf(song), 1);
        return song;
    }
}

// Own playlist mutations and refresh only the tables affected by each action
class CslSongListEditor {
    currentList = new CslPlaylist("cslgSongList", "#cslgSongListTable");
    mergedList = new CslPlaylist("cslgMerge", "#cslgMergedSongListTable");
    mergeButtons = new Map();
    imported = [];
    importFileName = "";
    tab = "cslgSongList";
    dirty = new Set(["cslgSongList", "cslgMerge", "cslgAnswer"]);
    request = 0;
    importRunning = false;

    get songs() {
        return this.currentList.songs;
    }

    get merged() {
        return this.mergedList.songs;
    }

    cancelSearch() {
        this.search?.abort();
        this.search = undefined;
        return ++this.request;
    }

    replaceSongs(songs, { resetSort = false, warning = "", normalized = false } = {}) {
        this.cancelSearch();
        this.currentList.replace(normalized ? songs : mergeCslAnimeAnswers(songs), resetSort);
        this.mergeButtons.clear();
        $("#cslgSongListWarning").text(warning);
        this.updateCounts();
        this.refresh("cslgSongList", "cslgAnswer");
    }

    merge(songs) {
        this.mergedList.replace(mergeCslSongs(this.merged, songs));
        for (const key of new Set(songs.map(cslAppearanceKey))) this.markMerged(key, true);
        this.updateCounts();
        this.refresh("cslgMerge");
    }

    clearMerged() {
        for (const song of this.merged) this.markMerged(cslAppearanceKey(song), false);
        this.mergedList.replace([], true);
        this.updateCounts();
        this.refresh("cslgMerge");
    }

    // Update duplicate rows together without rebuilding the current table
    markMerged(key, merged) {
        for (const button of this.mergeButtons.get(key) ?? []) {
            if (button.disabled === merged) continue;
            button.disabled = merged;
            button.title = merged ? "In merged list" : "Add to merged";
            button.firstChild.className = merged ? "fa fa-check" : "fa fa-plus";
        }
    }

    // Move just the affected row and leave the other playlist's sort intact
    moveRow(row, target, playlist) {
        const from = row.sectionRowIndex;
        const body = row.parentNode;
        if (target === from || target < 0 || target >= playlist.view.length) return;
        closeCslMediaPopover();
        const other = body.rows[target];
        playlist.move(from, target);
        if (target < from) other.before(row);
        else other.after(row);
        $(playlist.selector).find(".cslgSortCaret").remove();
        if (playlist === this.currentList) {
            this.cancelSearch();
            this.updateCounts();
        }
        renumberCslRows(body, Math.min(from, target), Math.max(from, target));
    }

    // Delete from the underlying playlist even when the current view is sorted
    remove(row, playlist) {
        const index = row.sectionRowIndex;
        const body = row.parentNode;
        const song = playlist.remove(index);
        if (playlist === this.mergedList) {
            this.markMerged(cslAppearanceKey(song), false);
        }
        else {
            this.cancelSearch();
            this.mergeButtons.get(cslAppearanceKey(song)).delete(row.querySelector(".cslgMergeSongButton"));
            mergeCslAnimeAnswers(this.songs);
            this.refresh("cslgAnswer");
        }
        row.remove();
        renumberCslRows(body, index, body.rows.length - 1);
        this.updateCounts();
    }

    updateCounts() {
        const count = this.songs.length;
        const merged = this.merged.length;
        $("#cslgSongListCount").text(count + (count === 1 ? " song" : " songs"));
        $("#cslgMergeCurrentCount").text(count + (count === 1 ? " current song" : " current songs"));
        $("#cslgMergeTotalCount").text(merged + (merged === 1 ? " merged song" : " merged songs"));
        $("#cslgMergeBadge").text(merged || "");
        if (!$("#cslgSettingsModal").is(":visible")) return;
        $("#cslgUseMergedListButton, #cslgMergeDownloadButton, #cslgMergeClearButton").prop("disabled", !merged);
        $("#cslgMergeCurrentListButton, #cslgSongListMergeAllButton, #cslgClearSongListButton").prop("disabled", !count);
        updateCslQuizSummary();
    }

    // Keep hidden tabs dirty until selected, including changes made by hotkeys
    refresh(...tabs) {
        for (const tab of tabs) this.dirty.add(tab);
        if (!this.dirty.has(this.tab) || !$("#cslgSettingsModal").is(":visible")) return;
        if (this.tab === this.currentList.tab) createSongListTable(this.currentList);
        if (this.tab === this.mergedList.tab) createSongListTable(this.mergedList);
        if (this.tab === "cslgAnswer") createAnswerTable();
        this.dirty.delete(this.tab);
    }
}

// Add the current playlist to the merged list
function mergeCurrentSongList() {
    editor.merge(editor.songs);
}

// Clear the active playlist and any outstanding search
function clearCurrentSongList() {
    editor.replaceSongs([]);
}

// Preserve the merged list's order independently of future edits
function transferMergedToCurrentSongList() {
    editor.replaceSongs([...editor.merged], { resetSort: true });
}

// Clear the merged playlist
function clearMergedSongList() {
    editor.clearMerged();
}

// Download either playlist in its stored order, independent of temporary table sorting
function downloadCslPlaylist(merged) {
    const songs = merged ? editor.merged : editor.songs;
    if (songs.length) {
        downloadJson(songs, merged ? "merged.json" : "song-list.json");
    }
    else {
        messageDisplayer.displayMessage("No songs", merged ? "Add some songs to the merged song list" : "Load a song list first");
    }
}

// Let only the current upload update the song list, tables, or error message
async function importSongListFile() {
    const file = this.files[0];
    this.value = "";
    if (!file) return;

    const request = editor.cancelSearch();
    try {
        const text = await file.text();
        if (request !== editor.request) return;
        handleData(JSON.parse(text));
        if (!editor.songs.length) messageDisplayer.displayMessage("0 song links found");
    }
    catch (error) {
        if (request !== editor.request) return;
        console.error(error);
        editor.updateCounts();
        messageDisplayer.displayMessage("Upload Error");
    }
}

// Connect the AnisongDB search form and filter panel
function bindSongSearchControls() {
    $("#cslgAnisongdbSearchButton").on("click", () => {
        anisongdbDataSearch();
    });
    $("#cslgAnisongdbQueryInput").on("keypress", (event) => {
        if (event.key === "Enter") {
            anisongdbDataSearch();
        }
    });
    $("#cslgAnisongdbToggleFiltersButton").on("click", () => {
        $("#cslgAnisongdbFilterOptions").stop(true, true).slideToggle(150);
    });
}

// Bind imports, filters, and bulk actions for the current song list
function bindSongListToolbarControls() {
    $("#cslgFileUploadInput").on("change", importSongListFile);
    $("#cslgPreviousGameLoadButton").on("click", () => {
        const id = $("#cslgPreviousGameSelect").val();
        const found = Object.values(songHistoryWindow.tabs[2].gameMap).find(game => game.quizId === id);
        if (found) handleData(found.songTable.rows);
    });
    $("#cslgFilterListMatchCaseCheckbox").on("change", function () {
        this.title = this.checked ? "Case sensitive (on)" : "Case sensitive (off)";
    });
    $("#cslgFilterListApplyButton").on("click", () => {
        filterSongList();
    });
    $("#cslgFilterListInput").on("keypress", (event) => {
        if (event.key === "Enter") {
            filterSongList();
        }
    });
    $("#cslgSongListMergeAllButton").on("click", mergeCurrentSongList);
    $("#cslgClearSongListButton").on("click", clearCurrentSongList);
}

// Bind the quiz options and the button that validates and starts the game
function bindQuizSettingsControls() {
    $("#cslgQuizSettingsContainer").on("input change", "input, select", updateCslQuizSummary);
    $("#cslgSongOrderSelect").on("change", function () {
        songOrderType = this.value;
    });
    // Show starting lives only when lives scoring is selected
    $("#cslgQuizScoringSelect").on("change", function () {
        $("#cslgQuizStartingLivesLabel").toggle(Number(this.value) === quiz.SCORE_TYPE_IDS.LIVES);
    });
    $("#cslgStartButton").on("click", () => {
        validateStart();
    });
}

// Update only the row numbers affected by a move or deletion
function renumberCslRows(body, first, last) {
    for (let i = first; i <= last; i++) body.rows[i].cells[0].firstElementChild.textContent = i + 1;
}

// Capture the pointer on the table so moving past the scroll area still finishes the drag
function bindCslRowDrag(table, playlist) {
    const body = table.tBodies[0];
    table.addEventListener("pointerdown", event => {
        const handle = event.target.closest(".cslgGrip");
        if (!handle || !event.isPrimary || event.button !== 0) return;
        event.preventDefault();
        handle.focus({ preventScroll: true });
        const row = handle.closest("tr");
        const pointer = event.pointerId;
        let y = event.clientY;
        let target = row;
        let frame;
        const listeners = new AbortController();
        const options = { signal: listeners.signal };
        const clearTarget = () => target.classList.remove("cslgDropBefore", "cslgDropAfter");
        const finish = commit => {
            listeners.abort();
            cancelAnimationFrame(frame);
            clearTarget();
            row.classList.remove("cslgDragging");
            body.classList.remove("cslgReordering");
            if (table.hasPointerCapture(pointer)) table.releasePointerCapture(pointer);
            if (commit && row.parentNode === body && target.parentNode === body) {
                editor.moveRow(row, target.sectionRowIndex, playlist);
                handle.focus({ preventScroll: true });
            }
        };
        const update = (release = false) => {
            if (row.parentNode !== body || !body.clientHeight) return finish(false);
            if (!body.classList.contains("cslgReordering")) {
                if (Math.abs(y - event.clientY) < 4) return;
                row.classList.add("cslgDragging");
                body.classList.add("cslgReordering");
            }
            const bounds = body.getBoundingClientRect();
            const top = Math.max(0, bounds.top);
            const bottom = Math.min(window.innerHeight, bounds.bottom);
            const point = Math.max(top + 1, Math.min(bottom - 2, y));
            const hit = document.elementFromPoint(bounds.left + bounds.width / 2, point)?.closest("tr");
            if (hit?.parentNode === body && hit !== target) {
                clearTarget();
                target = hit;
                if (hit !== row) hit.classList.add(hit.sectionRowIndex < row.sectionRowIndex ? "cslgDropBefore" : "cslgDropAfter");
            }
            if (release) return;
            const delta = y < top + 24 ? y - top - 24 : Math.max(0, y - bottom + 24);
            frame = null;
            if (delta) {
                const previous = body.scrollTop;
                body.scrollTop += Math.max(-18, Math.min(18, delta / 2));
                if (previous !== body.scrollTop) frame = requestAnimationFrame(() => update());
            }
        };
        table.setPointerCapture(pointer);
        table.addEventListener("pointermove", e => {
            if (e.pointerId !== pointer) return;
            y = e.clientY;
            if (!frame) frame = requestAnimationFrame(() => {
                frame = null;
                update();
            });
        }, options);
        table.addEventListener("pointerup", e => {
            if (e.pointerId !== pointer) return;
            y = e.clientY;
            cancelAnimationFrame(frame);
            update(true);
            if (!listeners.signal.aborted) finish(true);
        }, options);
        table.addEventListener("lostpointercapture", e => {
            if (e.pointerId === pointer) finish(false);
        }, options);
        document.addEventListener("keydown", e => {
            if (e.key === "Escape") {
                e.stopPropagation();
                finish(false);
            }
        }, { ...options, capture: true });
        table.addEventListener("pointercancel", e => {
            if (e.pointerId === pointer) finish(false);
        }, options);
    });
    table.addEventListener("keydown", event => {
        const handle = event.target.closest(".cslgGrip");
        if (!handle || !["ArrowUp", "ArrowDown"].includes(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        const row = handle.closest("tr");
        editor.moveRow(row, row.sectionRowIndex + (event.key === "ArrowUp" ? -1 : 1), playlist);
        handle.focus({ preventScroll: true });
        row.scrollIntoView({ block: "nearest" });
    });
}

// Bind merged song list actions and row ordering
function bindMergedSongListControls() {
    $("#cslgUseMergedListButton").on("click", () => {
        transferMergedToCurrentSongList();
        switchTab("cslgSongList");
    });
    $("#cslgMergeCurrentListButton").on("click", () => {
        mergeCurrentSongList();
    });
    $("#cslgMergeClearButton").on("click", () => {
        clearMergedSongList();
    });
    $("#cslgMergeDownloadButton").on("click", () => {
        downloadCslPlaylist(true);
    });
}

// Point users to Info only when the selected provider still needs a client ID
function updateCslMalHint() {
    $("#cslgMalHint").toggle($("#cslgListImportSourceSelect").val() === "myanimelist" && !malClientId);
}

// Connect anime-list imports to the editor and JSON downloads
function bindAnimeListImportControls() {
    $("#cslgListImportSourceSelect").on("change", updateCslMalHint);
    updateCslMalHint();
    $("#cslgImportInfoButton").on("click", () => {
        switchTab("cslgInfo");
        $("#cslgMalClientIdInput").trigger("focus");
    });
    $("#cslgListImportUsernameInput").on("keypress", (event) => {
        if (event.key === "Enter") {
            startImport();
        }
    });
    $("#cslgListImportStartButton").on("click", () => {
        startImport();
    });
    $("#cslgListImportUseButton, #cslgListImportMergeButton").on("click", function () {
        if (!editor.imported.length) return;
        try {
            if (this.id === "cslgListImportUseButton") {
                handleData(editor.imported);
                switchTab("cslgSongList");
            }
            else {
                const { songs, warnings } = normalizeCslSongs(editor.imported);
                if (!songs.length) throw new Error(warnings.join("; "));
                editor.merge(songs);
                switchTab("cslgMerge");
            }
        }
        catch (error) {
            $("#cslgListImportStatus").text(error.message);
        }
    });
    $("#cslgListImportDownloadButton").on("click", () => {
        if (!editor.imported.length) return;
        downloadJson(editor.imported, editor.importFileName);
    });
}

// Resolve every row action against the same view that rendered the table
function bindCslPlaylistControls(playlist) {
    const table = document.querySelector(playlist.selector);
    bindCslRowDrag(table, playlist);
    $(table)
        .on("click", "button[data-sort]", function (event) {
            const sort = this.dataset.sort;
            playlist.sortBy(sort);
            editor.refresh(playlist.tab);
            // Restore keyboard focus only when the sort was activated without a pointer.
            if (event.detail === 0) {
                table.querySelector(`button[data-sort="${sort}"]`).focus({ preventScroll: true });
            }
        })
        .on("click", ".cslgMergeSongButton", function () {
            editor.merge([playlist.view[this.closest("tr").sectionRowIndex]]);
        })
        .on("click", ".cslgSongLinksButton", function () {
            toggleCslMediaPopover(this, playlist.view[this.closest("tr").sectionRowIndex]);
        })
        .on("click", ".cslgRemoveSongButton", function () {
            closeCslMediaPopover();
            editor.remove(this.closest("tr"), playlist);
        });
}

// Connect both playlists and dismiss the shared media popover
function bindSongListTableControls() {
    bindCslPlaylistControls(editor.currentList);
    bindCslPlaylistControls(editor.mergedList);
    $(document).on("click", event => {
        if (!cslMediaPopoverButton || cslMediaPopoverButton.contains(event.target) || event.target.closest(".cslgMediaPopover")) return;
        closeCslMediaPopover();
    });
    document.addEventListener("scroll", closeCslMediaPopover, true);
    window.addEventListener("resize", closeCslMediaPopover);
    document.addEventListener("keydown", event => {
        if (event.key !== "Escape" || !cslMediaPopoverButton) return;
        const button = cslMediaPopoverButton;
        event.preventDefault();
        event.stopPropagation();
        closeCslMediaPopover();
        button.focus({ preventScroll: true });
    }, true);
}

// Save answer replacements and load existing entries into the editor
function bindAnswerReplacementControls() {
    $("#cslgApplyAnswerReplacementButton").on("click", function () {
        const oldName = $("#cslgOldAnswerInput").val().trim();
        const newName = $("#cslgNewAnswerInput").val().trim();
        if (!oldName) return;
        if (newName) replacedAnswers[oldName] = newName;
        else delete replacedAnswers[oldName];
        saveSettings();
        editor.refresh("cslgAnswer");
    });
    $("#cslgAnswerTable").on("click", "tbody tr", function () {
        const $row = $(this);
        $row.siblings(".cslgSelected").removeClass("cslgSelected");
        $row.addClass("cslgSelected");
        const oldName = $row.find("td.oldName").text();
        const newName = $row.find("td.newName").text();
        $("#cslgOldAnswerInput").val(oldName);
        $("#cslgNewAnswerInput").val(newName).trigger("focus");
    });
}

// Set initial field values and bind saved script preferences
function initializeSettingsControls() {
    $("#cslgSongListModeSelect").val("Anisongdb").on("change", function () {
        const val = this.value;
        const idMap = {
            "Anisongdb": "#cslgAnisongdbSearchRow",
            "Load File": "#cslgFileUploadRow",
            "Previous Game": "#cslgPreviousGameRow",
            "Filter List": "#cslgFilterListRow"
        };
        $(Object.values(idMap).join(",")).hide();
        $(idMap[val]).show();
        if (val !== "Anisongdb") {
            $("#cslgAnisongdbFilterOptions").stop(true, true).hide();
        }
        if (val === "Load File") $("#cslgAnisongdbQueryInput").val("");
        if (val === "Previous Game") loadPreviousGameOptions();
    });
    const $searchMode = $("#cslgAnisongdbModeSelect");
    for (const [mode, { label }] of Object.entries(anisongdbSearchModes)) {
        $searchMode.append($("<option>", { value: mode, text: label }));
    }
    $searchMode.val("artist");
    $("#cslgAnisongdbMaxOtherPeopleInput").val("99");
    $("#cslgAnisongdbMinGroupMembersInput").val("0");
    $("#cslgQuizSongCountInput").val("20");
    $("#cslgQuizGuessTimeInput").val("20");
    $("#cslgQuizExtraGuessTimeInput").val("0");
    $("#cslgQuizSampleRangeInput").val("0-100");
    $("#cslgQuizDifficultyRangeInput").val("0-100");
    $("#cslgSongListModeSelect").trigger("change");
    $("#cslgLobbyButtonOffsetInput").val(CSLButtonCSS);
    $("#cslgResetLobbyButtonOffsetButton").on("click", () => {
        CSLButtonCSS = "calc(25% - 250px)";
        $("#cslgLobbyButtonOffsetInput").val(CSLButtonCSS);
    });
    $("#cslgSaveLobbyButtonOffsetButton").on("click", () => {
        const val = $("#cslgLobbyButtonOffsetInput").val();
        if (val) {
            CSLButtonCSS = val;
            saveSettings();
            applyStyles();
        }
        else {
            messageDisplayer.displayMessage("Error");
        }
    });
    $("#cslgShowCslMessagesCheckbox").prop("checked", showCSLMessages).on("click", () => {
        showCSLMessages = !showCSLMessages;
        saveSettings();
    });
    $("#cslgPromptAllAutocompleteButton").on("click", () => {
        cslController.promptLobby(CSL_LOBBY_COMMAND.AUTOCOMPLETE);
    });
    $("#cslgPromptAllVersionButton").on("click", () => {
        cslController.promptLobby(CSL_LOBBY_COMMAND.VERSION);
    });
    $("#cslgPromptAllMessagesButton").on("click", () => {
        cslController.promptLobby(CSL_LOBBY_COMMAND.MESSAGES);
    });
    $("#cslgMalClientIdInput").val(malClientId).on("change", function () {
        malClientId = this.value.trim();
        updateCslMalHint();
        saveSettings();
    });
}

// Render bindings and dispatch the configured keyboard actions
function setupHotkeys() {
    hotkeyController.renderTable(document.createElement("tbody"));
    const groups = {
        cslgQuizHotkeys: ["cslgWindow", "start", "stop"],
        cslgListHotkeys: ["clearSongList", "downloadSongList"],
        cslgMergeHotkeys: ["mergeAll", "transferMerged", "clearMerged", "downloadMerged"]
    };
    for (const [id, actions] of Object.entries(groups)) {
        const body = document.getElementById(id);
        for (const action of actions) {
            const { button, clear } = hotkeyController.editors.get(action);
            button.before(clear);
            body.append(button.closest("tr"));
        }
    }
    hotkeyController.start();
}

// Register script information for the installed userscripts menu
function registerScriptInfo() {
    AMQ_addScriptData({
        name: "Custom Song List Game",
        author: "kempanator",
        version: GM_info.script.version,
        link: "https://github.com/kempanator/amq-scripts/raw/main/amqCustomSongListGame.user.js",
        description: `
            </ul><b>How to start a custom song list game:</b>
                <li>Create a solo or multiplayer lobby (all players need this script)</li>
                <li>Click the CSL button in the top right</li>
                <li>Create or upload a list in the song list tab</li>
                <li>Change settings in the settings tab</li>
                <li>Fix any invalid answers in the answer tab</li>
                <li>Click start to play the quiz</li>
            </ul>
        `
    });
}

// === Quiz settings and playlist selection ===

// Validate all settings and attempt to start csl quiz
function validateStart() {
    if (!lobby.inLobby) return;
    if (!cslSupportedRoom()) return messageDisplayer.displayMessage("Unable to start", "Use a normal solo or multiplayer lobby");
    if (!lobby.isHost) {
        return messageDisplayer.displayMessage("Unable to start", "Must be host");
    }
    if (lobby.numberOfPlayers !== lobby.numberOfPlayersReady) {
        return messageDisplayer.displayMessage("Unable to start", "All players must be ready");
    }
    if (!editor.songs.length) {
        return messageDisplayer.displayMessage("Unable to start", "No songs");
    }
    if (autoCompleteController.list.length === 0) {
        return messageDisplayer.displayMessage("Unable to start", "Waiting for AMQ autocomplete");
    }
    const numSongs = Number($("#cslgQuizSongCountInput").val());
    if (!Number.isInteger(numSongs) || numSongs < 1) {
        return messageDisplayer.displayMessage("Unable to start", "Invalid number of songs");
    }
    const guessTime = Number($("#cslgQuizGuessTimeInput").val());
    if (!Number.isInteger(guessTime) || guessTime < 1 || guessTime > 99) {
        return messageDisplayer.displayMessage("Unable to start", "Invalid guess time");
    }
    const extraGuessTime = Number($("#cslgQuizExtraGuessTimeInput").val());
    if (!Number.isInteger(extraGuessTime) || extraGuessTime < 0 || extraGuessTime > 15) {
        return messageDisplayer.displayMessage("Unable to start", "Invalid extra guess time");
    }
    const startPointText = $("#cslgQuizSampleRangeInput").val().trim();
    const sampleRange = parseCslRange(startPointText, true);
    if (!sampleRange) {
        return messageDisplayer.displayMessage("Unable to start", "Song start sample must be a number or range 0-100");
    }
    startPointRange = sampleRange;
    if (!cslValidPercentRange(startPointRange)) {
        return messageDisplayer.displayMessage("Unable to start", "Song start sample must be a number or range 0-100");
    }
    const difficultyText = $("#cslgQuizDifficultyRangeInput").val().trim();
    const selectedDifficulty = parseCslRange(difficultyText);
    if (!selectedDifficulty) {
        return messageDisplayer.displayMessage("Unable to start", "Difficulty must be a range 0-100");
    }
    difficultyRange = selectedDifficulty;
    if (!cslValidPercentRange(difficultyRange)) {
        return messageDisplayer.displayMessage("Unable to start", "Difficulty must be a range 0-100");
    }
    const selected = selectCslQuizSongs(numSongs);
    if (!selected.length) return messageDisplayer.displayMessage("Unable to start", "No songs match the settings");
    const scoreType = Number($("#cslgQuizScoringSelect").val());
    if (![quiz.SCORE_TYPE_IDS.COUNT, quiz.SCORE_TYPE_IDS.LIVES].includes(scoreType)) {
        return messageDisplayer.displayMessage("Unable to start", "Choose Count or Lives in the CSL settings");
    }
    const lives = Number($("#cslgQuizStartingLivesInput").val());
    if (!Number.isInteger(lives) || lives < 1 || lives > 5) return messageDisplayer.displayMessage("Unable to start", "Starting lives must be between 1 and 5");
    if (lobby.settings.teamSize > 1) return messageDisplayer.displayMessage("Unable to start", "Set team size to 1 for custom song list games");
    const config = {
        totalSongs: selected.length, guessTime, extraGuessTime, scoreType,
        lives, fastSkip: $("#cslgSettingsFastSkipCheckbox").prop("checked"),
        fullSongRange: $("#cslgSettingsFullSongRangeCheckbox").prop("checked"),
        quizId: crypto.randomUUID(), startTime: new Date().toISOString()
    };
    try {
        const plan = selected.map(createCslQuizSong);
        cslController.start(config, plan);
        closeSettingsModal();
    }
    catch (error) {
        messageDisplayer.displayMessage("Unable to start", error.message);
    }
}

// Parse the existing numeric syntax, allowing a single value only for song samples
function parseCslRange(text, allowSingle = false) {
    if (allowSingle && /^[0-9]+$/.test(text)) {
        const value = parseInt(text);
        return [value, value];
    }
    const match = /^([0-9]+)[\s-]+([0-9]+)$/.exec(text);
    if (!match) return null;
    return [parseInt(match[1]), parseInt(match[2])];
}

// Require an ordered percentage interval without changing the parsed values
function cslValidPercentRange([low, high]) {
    return !(low < 0 || low > 100 || high < 0 || high > 100 || low > high);
}

// Preview eligibility using the same filters as Start without shuffling the list
function updateCslQuizSummary() {
    const requested = Number($("#cslgQuizSongCountInput").val());
    const guess = $("#cslgQuizGuessTimeInput").val();
    const extra = Number($("#cslgQuizExtraGuessTimeInput").val());
    const lives = Number($("#cslgQuizStartingLivesInput").val());
    const scoring = Number($("#cslgQuizScoringSelect").val()) === quiz.SCORE_TYPE_IDS.LIVES
        ? lives + (lives === 1 ? " life" : " lives")
        : "Count";
    const range = parseCslRange($("#cslgQuizDifficultyRangeInput").val().trim());
    const valid = range && cslValidPercentRange(range);
    const matches = valid ? matchingCslQuizSongs(range).length : 0;
    const total = Number.isInteger(requested) && requested > 0 ? Math.min(requested, matches) : 0;
    const time = guess + "s" + (extra ? " + " + extra + "s" : "");
    $("#cslgQuizSummary").text([total + (total === 1 ? " song" : " songs"), time, scoring].join(" · "));
    $("#cslgMatchCount").text(valid
        ? matches + " of " + editor.songs.length + " songs match" + (matches < requested ? " · Fewer than requested" : "")
        : "Check the difficulty range");
}

// Keep eligible songs in the stored playlist order
function matchingCslQuizSongs([low, high]) {
    const ops = $("#cslgSettingsOpeningCheckbox").prop("checked");
    const eds = $("#cslgSettingsEndingCheckbox").prop("checked");
    const ins = $("#cslgSettingsInsertCheckbox").prop("checked");
    const tv = $("#cslgSettingsTvCheckbox").prop("checked");
    const movie = $("#cslgSettingsMovieCheckbox").prop("checked");
    const ova = $("#cslgSettingsOvaCheckbox").prop("checked");
    const ona = $("#cslgSettingsOnaCheckbox").prop("checked");
    const special = $("#cslgSettingsSpecialCheckbox").prop("checked");
    const other = $("#cslgSettingsOtherCheckbox").prop("checked");
    const dub = $("#cslgSettingsDubCheckbox").prop("checked");
    const rebroadcast = $("#cslgSettingsRebroadcastCheckbox").prop("checked");
    const performances = {
        standard: $("#cslgSettingsStandardCheckbox").prop("checked"),
        character: $("#cslgSettingsCharacterCheckbox").prop("checked"),
        chanting: $("#cslgSettingsChantingCheckbox").prop("checked"),
        instrumental: $("#cslgSettingsInstrumentalCheckbox").prop("checked")
    };
    const correctGuesses = $("#cslgSettingsCorrectGuessCheckbox").prop("checked");
    const incorrectGuesses = $("#cslgSettingsIncorrectGuessCheckbox").prop("checked");
    return editor.songs.filter(song => songTypeFilter(song, ops, eds, ins)
        && animeTypeFilter(song, tv, movie, ova, ona, special, other)
        && performanceTypeFilter(song, performances)
        && difficultyFilter(song, low, high)
        && guessTypeFilter(song, correctGuesses, incorrectGuesses)
        && broadcastTypeFilter(song, dub, rebroadcast));
}

// Apply the chosen playback order only when starting a quiz
function selectCslQuizSongs(numSongs) {
    const songs = matchingCslQuizSongs(difficultyRange);
    if (songOrderType === "random") shuffleArray(songs);
    else if (songOrderType === "descending") songs.reverse();
    return songs.slice(0, numSongs);
}

// Snapshot accepted titles and media sampling before the editable list can change
function createCslQuizSong(song) {
    const snapshot = cslClone(song);
    const titles = cslSharedTitles.get(song);
    if (titles) snapshot.altAnimeNamesAnswers = [...titles].filter(title => !song.altAnimeNames.includes(title));
    const answers = [
        ...snapshot.altAnimeNames,
        ...snapshot.altAnimeNamesAnswers,
        snapshot.animeRomajiName,
        snapshot.animeEnglishName
    ];
    const acceptedAnswers = answers
        .flatMap(answer => [answer, replacedAnswers[answer] || ""])
        .filter(Boolean)
        .map(answer => answer.trim().toLowerCase());
    snapshot.acceptedAnswers = [...new Set(acceptedAnswers)];
    snapshot.sample = getStartPoint();
    const metadataSize = new TextEncoder().encode(JSON.stringify(snapshot)).length;
    if (metadataSize > 8192) throw new Error("Song metadata is too large: " + snapshot.songName);
    return snapshot;
}

// Reveal only metadata consumed by AMQ, retaining its duplicate names and links
function createCslResultSong(song) {
    return Object.fromEntries(CSL_SONG_FIELDS.map(field => [field, song[field]]));
}

// Get start point value (0-100)
function getStartPoint() {
    return Math.floor(Math.random() * (startPointRange[1] - startPointRange[0] + 1)) + startPointRange[0];
}

// Return true if song type is allowed
function songTypeFilter(song, ops, eds, ins) {
    const type = song.songType;
    if (ops && type === 1) return true;
    if (eds && type === 2) return true;
    if (ins && type === 3) return true;
    return false;
}

// Match named anime types, with Other covering every unlisted or missing type
function animeTypeFilter(song, tv, movie, ova, ona, special, other) {
    switch ((song.animeType || "").trim().toLowerCase()) {
        case "tv": return tv;
        case "movie": return movie;
        case "ova": return ova;
        case "ona": return ona;
        case "special": return special;
        default: return other;
    }
}

// Match AnisongDB search by including other and missing categories with Standard
function performanceTypeFilter(song, allowed) {
    switch (song.songCategory.toLowerCase()) {
        case "character": return allowed.character;
        case "chanting": return allowed.chanting;
        case "instrumental": return allowed.instrumental;
        default: return allowed.standard;
    }
}

// Filter normalized difficulty, including unknown values when the full range is selected
function difficultyFilter(song, low, high) {
    if (low === 0 && high === 100) return true;
    const difficulty = song.songDifficulty;
    return difficulty !== null && difficulty >= low && difficulty <= high;
}

// Return true if guess type is allowed
// Songs with null will only pass if both true
function guessTypeFilter(song, correctGuesses, incorrectGuesses) {
    if (correctGuesses && incorrectGuesses) return true;
    if (correctGuesses && song.correctGuess === true) return true;
    if (incorrectGuesses && song.incorrectGuess === true) return true;
    return false;
}

// Return true if the song is allowed under the selected broadcast type
function broadcastTypeFilter(song, dub, rebroadcast) {
    if (!dub && song.dub) return false;
    if (!rebroadcast && song.rebroadcast) return false;
    return true;
}

// Open the editor and fetch autocomplete if CSL has no names yet
function openSettingsModal() {
    if (!lobby.inLobby) return;
    if ($("#cslgSongListModeSelect").val() === "Previous Game") {
        loadPreviousGameOptions();
    }
    $("#cslgSettingsModal").modal("show");
    const now = performance.now();
    if (autoCompleteController.list.length === 0 && now >= nextAutocompleteRequestAt) {
        // Avoid requesting the full catalog twice when the window is reopened quickly
        nextAutocompleteRequestAt = now + 5000;
        autoCompleteController.updateList();
    }
}

// Close custom song list settings modal
function closeSettingsModal() {
    $("#cslgSettingsModal").modal("hide");
}

// Load previous game options in song list window
function loadPreviousGameOptions() {
    const $select = $("#cslgPreviousGameSelect").empty();
    const games = [];
    for (const game of Object.values(songHistoryWindow.tabs[2].gameMap)) {
        if (game.songTable.rows.length) {
            games.push({
                roomName: localizationHandler.translate(game.roomNameKey),
                startTime: game.startTime,
                quizId: game.quizId
            });
        }
    }
    games.sort((a, b) => b.startTime - a.startTime);
    for (const game of games) {
        const text = `${game.roomName} - ${game.startTime.format("YYYY-MM-DD HH:mm")}`;
        $select.append($("<option>", { text: text, val: game.quizId }));
    }
}

// === Remote song search ===

// Read the selected AnisongDB search and filters
function anisongdbDataSearch() {
    const mode = $("#cslgAnisongdbModeSelect").val();
    const query = $("#cslgAnisongdbQueryInput").val();
    const options = {
        partial: $("#cslgAnisongdbPartialMatchCheckbox").prop("checked"),
        matchCase: $("#cslgAnisongdbMatchCaseCheckbox").prop("checked"),
        ignoreDuplicates: $("#cslgAnisongdbIgnoreDuplicatesCheckbox").prop("checked"),
        maxOtherPeople: parseInt($("#cslgAnisongdbMaxOtherPeopleInput").val()),
        minGroupMembers: parseInt($("#cslgAnisongdbMinGroupMembersInput").val()),
        arrangement: $("#cslgAnisongdbArrangementCheckbox").prop("checked"),
        ops: $("#cslgAnisongdbOpeningCheckbox").prop("checked"),
        eds: $("#cslgAnisongdbEndingCheckbox").prop("checked"),
        ins: $("#cslgAnisongdbInsertCheckbox").prop("checked"),
        normal: $("#cslgAnisongdbNormalCheckbox").prop("checked"),
        dub: $("#cslgAnisongdbDubCheckbox").prop("checked"),
        rebroadcast: $("#cslgAnisongdbRebroadcastCheckbox").prop("checked"),
        standard: $("#cslgAnisongdbStandardCheckbox").prop("checked"),
        character: $("#cslgAnisongdbCharacterCheckbox").prop("checked"),
        chanting: $("#cslgAnisongdbChantingCheckbox").prop("checked"),
        instrumental: $("#cslgAnisongdbInstrumentalCheckbox").prop("checked"),
        animeTypes: $("#cslgAnisongdbAnimeTypes input:checked").map((_, input) => input.value).get()
    };
    if (query && !isNaN(options.maxOtherPeople) && !isNaN(options.minGroupMembers)) {
        getAnisongdbData(mode, query, options);
    }
}

// Replace the editor list only if this search is still the latest operation
async function getAnisongdbData(mode, query, options) {
    const requestId = editor.cancelSearch();
    const controller = new AbortController();
    editor.search = controller;
    $("#cslgSongListCount").text("Loading...");

    try {
        const filters = buildAnisongdbFilters(options);
        const request = buildAnisongdbRequest(mode, query, { ...options, filters });
        const results = await fetchAnisongdb(request, controller.signal);
        if (requestId !== editor.request) return;
        handleData(results);
    }
    catch (error) {
        if (requestId !== editor.request) return;
        editor.updateCounts();
        $("#cslgSongListWarning").text(error.message);
    }
    finally {
        if (editor.search === controller) editor.search = undefined;
    }
}

// Convert the editor's filter controls to the AnisongDB payload
function buildAnisongdbFilters(options) {
    if (!options.animeTypes.length) throw new Error("Select at least one anime type.");
    const songTypes = [];
    const broadcasts = [];
    const songCategories = [];
    if (options.ops) songTypes.push("opening");
    if (options.eds) songTypes.push("ending");
    if (options.ins) songTypes.push("insert");
    if (options.normal) broadcasts.push("normal");
    if (options.dub) broadcasts.push("dub");
    if (options.rebroadcast) broadcasts.push("rebroadcast");
    if (options.standard) songCategories.push("standard", "other"); // Matches anisongdb frontend
    if (options.character) songCategories.push("character");
    if (options.chanting) songCategories.push("chanting");
    if (options.instrumental) songCategories.push("instrumental");
    return { song_types: songTypes, broadcasts, song_categories: songCategories, anime_types: options.animeTypes };
}

// Keep search routes and query fields consistent across both search interfaces
function buildAnisongdbRequest(mode, query, options) {
    const { filter, parameter } = anisongdbSearchModes[mode];
    const body = { ignore_duplicate: options.ignoreDuplicates };
    if (options.filters) body.filters = options.filters;

    if (filter) {
        const searchFilter = {
            search: query,
            partial_match: options.partial,
            match_case: options.matchCase
        };
        if (mode === "composer") searchFilter.arrangement = options.arrangement;
        if (mode === "artist" || mode === "composer") {
            searchFilter.group_granularity = options.minGroupMembers;
            searchFilter.max_other_artist = options.maxOtherPeople;
        }
        body.and_logic = false;
        body[filter] = searchFilter;
        return { endpoint: "search_request", body };
    }

    body[parameter] = mode === "season" ? query : query.trim().split(/[\s,]+/).map(Number);
    return { endpoint: parameter + "_request", body };
}

// Use a separate abort controller so timeouts are reported and canceled searches stay quiet
async function fetchAnisongdb({ endpoint, body }, signal) {
    const controller = new AbortController();
    const forwardAbort = () => controller.abort(signal.reason);
    if (signal?.aborted) forwardAbort();
    else signal?.addEventListener("abort", forwardAbort, { once: true });
    const timeout = setTimeout(() => controller.abort(new Error("AnisongDB request timed out.")), 25000);

    try {
        const response = await fetch(anisongdbApiBase + endpoint, {
            method: "POST",
            headers: {
                "Accept": "application/json",
                "Content-Type": "application/json",
                "X-Client-Id": anisongdbClientId
            },
            body: JSON.stringify(body),
            signal: controller.signal
        });

        let results;
        try {
            results = await response.json();
        }
        catch {
            if (response.ok) throw new Error("AnisongDB returned invalid JSON.");
        }
        if (!response.ok || !Array.isArray(results)) {
            throw new Error(getAnisongdbErrorMessage(results, response));
        }
        return results;
    }
    catch (error) {
        if (controller.signal.aborted) throw controller.signal.reason;
        throw error;
    }
    finally {
        clearTimeout(timeout);
        signal?.removeEventListener("abort", forwardAbort);
    }
}

// Prefer API error details and retain the HTTP status if no details were returned
function getAnisongdbErrorMessage(data, response) {
    const detail = data?.detail;
    if (typeof detail === "string" && detail) return detail;
    if (Array.isArray(detail)) {
        const messages = detail.map(item => item?.msg).filter(Boolean);
        if (messages.length) return messages.join("\n");
    }
    const apiMessage = data?.errors?.[0]?.message;
    if (typeof apiMessage === "string" && apiMessage) return apiMessage;
    if (typeof data?.error === "string" && data.error) return data.error;
    if (typeof data?.message === "string" && data.message) return data.message;
    if (response.ok) return "AnisongDB returned an invalid song list.";
    return "AnisongDB request failed: HTTP " + response.status;
}

// Bound external API requests and preserve HTTP/API failure information
async function fetchCslJson(url, options = {}) {
    const controller = new AbortController();
    const forwardAbort = () => controller.abort();
    if (options.signal?.aborted) controller.abort();
    options.signal?.addEventListener("abort", forwardAbort, { once: true });
    const timeout = setTimeout(() => controller.abort(new Error("Request timed out")), 25000);
    try {
        const response = await fetch(url, { ...options, signal: controller.signal });
        const json = await response.json();
        if (!response.ok || json.errors?.length || json.error) {
            throw new Error(json.errors?.[0]?.message || json.error || JSON.stringify(json.detail || `HTTP ${response.status}`));
        }
        return json;
    }
    finally {
        clearTimeout(timeout);
        options.signal?.removeEventListener("abort", forwardAbort);
    }
}

// Replace the editor list only after an entire import has been normalized
function handleData(data) {
    const result = normalizeCslSongs(data);
    if (!result.songs.length && result.warnings.length) throw new Error(result.warnings.join("; "));
    editor.replaceSongs(result.songs, { resetSort: true, normalized: true, warning: result.warnings.join("; ") });
}

// Song tables and editor filtering

// Sort only the display copy so playback continues using the stored list order
function sortCslSongListView(view, language, { column, ascending }) {
    if (column === "vintage") {
        const vintages = new Map(view.map(song => [song, parseAnimeVintage(song.animeVintage)]));
        view.sort((first, second) => {
            return compareSortValues(vintages.get(first), vintages.get(second), ascending, compareVintages);
        });
        return;
    }

    const songKeys = {
        artist: "songArtist",
        difficulty: "songDifficulty",
        anime: language
    };
    const key = songKeys[column] ?? column;
    const getValue = column === "songType" ? song => song : song => song[key];
    const compare = column === "songType" ? compareSongTypes : undefined;
    view.sort((first, second) => compareSortValues(getValue(first), getValue(second), ascending, compare));
}

// Append a text cell without parsing imported content as markup
function cslTableCell(row, className, text = "") {
    const cell = row.insertCell();
    cell.className = className;
    cell.textContent = text ?? "";
    return cell;
}

// Build the action buttons once per table, then clone them for each row
function cslTableActions(...icons) {
    const cell = document.createElement("td");
    cell.className = "action";
    for (const icon of icons) {
        const button = document.createElement("i");
        button.className = "fa fa-" + icon + " clickAble";
        button.setAttribute("aria-hidden", "true");
        cell.append(button);
    }
    return cell;
}

// Make the grip and row number a single target for dragging and keyboard moves
function addCslRowNumber(row, index) {
    const cell = cslTableCell(row, "number");
    const grip = document.createElement("button");
    grip.type = "button";
    grip.className = "cslgFlat cslgGrip";
    grip.title = "Drag to reorder or click and use the up and down arrow keys";
    grip.textContent = index + 1;
    cell.append(grip);
}

// Render a sort control and indicate the current sort direction
function createCslSortButton(label, column, sort) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "cslgFlat cslgSortButton";
    button.dataset.sort = column;
    button.textContent = label;
    if (sort.column === column) {
        const caret = document.createElement("i");
        caret.className = "fa cslgSortCaret " + (sort.ascending ? "fa-caret-up" : "fa-caret-down");
        caret.setAttribute("aria-hidden", "true");
        button.append(caret);
    }
    return button;
}

// Group the sortable labels by cell and mark the active column for this playlist
function createCslPlaylistHeader(sort) {
    const columns = [
        ["number", "#"],
        ["song", "Song", "songName", [["Artist", "artist"]]],
        ["anime", "Anime", "anime", [["Type", "songType"], ["Vintage", "vintage"]]],
        ["difficulty", "Dif", "difficulty"],
        ["action", ""]
    ];
    const header = document.createElement("tr");
    for (const [className, label, column, details = []] of columns) {
        const cell = document.createElement("th");
        cell.scope = "col";
        cell.className = className;
        cell.append(column ? createCslSortButton(label, column, sort) : label);
        for (const [name, key] of details) {
            const detail = document.createElement("span");
            detail.className = "cslgTableDetail";
            detail.append(createCslSortButton(name, key, sort));
            cell.append(detail);
        }
        header.append(cell);
    }
    return header;
}

// Create the playlist actions once per table so rows can clone them
function createCslPlaylistActions(merged) {
    const actions = document.createElement("td");
    actions.className = "action";
    const controls = document.createElement("div");
    controls.className = "cslgRowActions";
    const buttons = [
        ["music", "Song links", "cslgSongLinksButton"],
        ["trash", "Remove song", "cslgRemoveSongButton"]
    ];
    if (!merged) buttons.unshift(["plus", "Add to merged", "cslgMergeSongButton"]);
    for (const [iconName, title, className] of buttons) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "cslgFlat " + className;
        button.title = title;
        const icon = document.createElement("i");
        icon.className = "fa fa-" + iconName;
        icon.setAttribute("aria-hidden", "true");
        button.append(icon);
        controls.append(button);
    }
    actions.append(controls);
    return actions;
}

// Stack the secondary metadata under the main label without parsing either as HTML
function appendCslTableDetail(cell, text) {
    if (!text) return;
    const detail = document.createElement("div");
    detail.className = "cslgTableDetail";
    detail.textContent = text;
    cell.append(detail);
}

// Render either playlist in its current display order
function createSongListTable(playlist) {
    closeCslMediaPopover();
    const language = options.useRomajiNames ? "animeRomajiName" : "animeEnglishName";
    const merged = playlist === editor.mergedList;
    if (!merged) editor.mergeButtons.clear();
    playlist.prepareView(language);
    const actions = createCslPlaylistActions(merged);
    const rows = document.createDocumentFragment();
    playlist.view.forEach((song, index) => {
        const row = document.createElement("tr");
        addCslRowNumber(row, index);
        appendCslTableDetail(cslTableCell(row, "song", song.songName), song.songArtist);
        const songType = formatSongType(song.songType, song.songTypeNumber);
        const animeDetail = [songType, song.animeVintage].filter(Boolean).join(" · ");
        appendCslTableDetail(cslTableCell(row, "anime", song[language]), animeDetail);
        cslTableCell(row, "difficulty", Number.isFinite(song.songDifficulty) ? Math.floor(song.songDifficulty) : "");
        const controls = actions.cloneNode(true);
        if (!merged) {
            const key = cslAppearanceKey(song);
            if (!editor.mergeButtons.has(key)) editor.mergeButtons.set(key, new Set());
            editor.mergeButtons.get(key).add(controls.querySelector(".cslgMergeSongButton"));
        }
        row.append(controls);
        rows.append(row);
    });
    if (!merged) {
        for (const song of editor.merged) editor.markMerged(cslAppearanceKey(song), true);
    }
    const table = document.querySelector(playlist.selector);
    table.tHead.replaceChildren(createCslPlaylistHeader(playlist.sort));
    table.tBodies[0].replaceChildren(rows);
}

// Create answer table
function createAnswerTable() {
    const body = document.querySelector("#cslgAnswerTable tbody");
    body.replaceChildren();
    $("#cslgAnswerProgress, #cslgAnswerResults").hide();
    if (editor.songs.length === 0) {
        $("#cslgAnswerStatus").text("No list loaded");
        return;
    }
    const { lowerNameSet } = getAnimeAutocompleteIndex();
    if (lowerNameSet.size === 0) {
        $("#cslgAnswerStatus").text("Waiting for AMQ autocomplete");
        return;
    }
    const animeList = new Set();
    const missingAnimeList = [];
    for (const song of editor.songs) {
        const answers = [song.animeEnglishName, song.animeRomajiName].concat(song.altAnimeNames, song.altAnimeNamesAnswers);
        for (const answer of answers) if (answer) animeList.add(answer);
    }
    for (const anime of animeList) {
        if (!lowerNameSet.has(anime.toLowerCase())) {
            missingAnimeList.push(anime);
        }
    }
    const resolved = title => lowerNameSet.has((replacedAnswers[title] || "").toLowerCase());
    missingAnimeList.sort((a, b) => Number(resolved(a)) - Number(resolved(b)) || a.localeCompare(b));
    const total = missingAnimeList.length;
    const fixed = missingAnimeList.filter(resolved).length;
    $("#cslgAnswerStatus").text(total ? fixed + " of " + total + " matched" : "All titles found in AMQ");
    if (!total) return;
    $("#cslgAnswerProgress").show().find(".progress-bar").css("width", fixed / total * 100 + "%");
    $("#cslgAnswerReview").text(total === fixed ? "All matched" : (total - fixed) + " to review").toggleClass("cslgWarning", fixed < total);
    $("#cslgAnswerResults").show();
    const selected = $("#cslgOldAnswerInput").val();
    const rows = document.createDocumentFragment();
    const edit = cslTableActions("pencil");
    edit.className = "edit";
    for (const anime of missingAnimeList) {
        const row = document.createElement("tr");
        cslTableCell(row, "oldName", anime);
        cslTableCell(row, "newName", replacedAnswers[anime]);
        row.classList.add(resolved(anime) ? "cslgResolved" : "cslgWarning");
        if (anime === selected) row.classList.add("cslgSelected");
        row.append(edit.cloneNode(true));
        rows.append(row);
    }
    body.append(rows);
}

// Open one popover at a time and resolve links just as quiz playback does
function toggleCslMediaPopover(button, song) {
    const wasOpen = button === cslMediaPopoverButton;
    closeCslMediaPopover();
    if (wasOpen) return;

    const content = document.createElement("div");
    content.className = "cslgMediaLinks";
    for (const [format, link] of [["MP3", song.audio], ["480p", song.video480], ["720p", song.video720]]) {
        const url = resolveCslMediaUrl(link);
        if (!url) continue;
        const parsed = new URL(url);
        const label = document.createElement("strong");
        label.textContent = format;
        const anchor = document.createElement("a");
        anchor.target = "_blank";
        anchor.rel = "noopener noreferrer";
        anchor.href = url;
        anchor.textContent = parsed.pathname.split("/").at(-1) || parsed.hostname;
        anchor.title = url;
        content.append(label, anchor);
    }
    if (!content.childElementCount) content.textContent = "No media links available.";

    cslMediaPopoverButton = button;
    $(button).popover({
        trigger: "manual",
        placement: "auto left",
        container: "#cslgSettingsModal",
        animation: false,
        html: true,
        content,
        template: `<div class="popover cslgMediaPopover"><div class="arrow"></div><div class="popover-content"></div></div>`
    }).popover("show");
}

// Dispose of the overlay before its row moves or is replaced
function closeCslMediaPopover() {
    if (!cslMediaPopoverButton) return;
    const button = cslMediaPopoverButton;
    cslMediaPopoverButton = undefined;
    $(button).popover("destroy");
    button.title = button.dataset.originalTitle;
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

// Compare parsed vintages by year and then season
function compareVintages(first, second) {
    if (first.year !== second.year) return first.year - second.year;
    return ANIME_VINTAGE_SEASON_ORDER[first.season] - ANIME_VINTAGE_SEASON_ORDER[second.season];
}

// Compare song types, then the opening or ending number
function compareSongTypes(first, second) {
    if (first.songType !== second.songType) {
        return first.songType - second.songType;
    }
    if (first.songType !== 3) {
        return (first.songTypeNumber || 0) - (second.songTypeNumber || 0);
    }
    return 0;
}

// Apply one editor filter while keeping invalid input from changing the list
function filterSongList() {
    const keep = $("#cslgFilterModeSelect").val() === "Keep";
    const key = $("#cslgFilterKeySelect").val();
    const text = $("#cslgFilterListInput").val();
    const caseSensitive = $("#cslgFilterListMatchCaseCheckbox").prop("checked");
    const matches = createCslSongFilter(key, text, caseSensitive);
    if (matches === null) return;
    if (matches) {
        editor.replaceSongs(editor.songs.filter(song => {
            const match = matches(song);
            return keep ? match : !match;
        }));
    }
}

// Return a predicate, null for invalid input, or undefined for an unknown field
function createCslSongFilter(key, text, caseSensitive) {
    const includes = (value, query) => {
        if (caseSensitive) return value.includes(query);
        return value.toLowerCase().includes(query.toLowerCase());
    };
    switch (key) {
        case "Anime":
            if (!text) return null;
            return song => includes(song.animeRomajiName, text) || includes(song.animeEnglishName, text);
        case "Artist":
            if (!text) return null;
            return song => includes(song.songArtist, text);
        case "Song Name":
            if (!text) return null;
            return song => includes(song.songName, text);
        case "Song Type": {
            const query = text.toLowerCase().trim();
            if (!query) return null;
            const number = parseInt(query.match(/[0-9]+/)?.[0]) || null;
            let type;
            let typeNumber = number;
            if (query.startsWith("o")) type = 1;
            else if (query.startsWith("e")) type = 2;
            else if (query.startsWith("i")) {
                type = 3;
                typeNumber = null;
            }
            else return null;
            return song => song.songType === type && (!typeNumber || typeNumber === song.songTypeNumber);
        }
        case "Anime Type": {
            const query = text.toLowerCase().trim();
            if (!query) return null;
            return song => song.animeType && query === song.animeType.toLowerCase();
        }
        case "Difficulty": {
            const query = text.toLowerCase().trim();
            if (!query) return null;
            if (query === "null") return song => song.songDifficulty === null;
            const [low, high] = query.split(/[\s-]+/).map(Number);
            if (isNaN(low) || isNaN(high) || low > high) return null;
            return song => Number.isFinite(song.songDifficulty) && song.songDifficulty >= low && song.songDifficulty <= high;
        }
        case "Vintage": {
            const query = text.toLowerCase().trim();
            if (!query) return null;
            if (query === "null") return song => song.animeVintage === null;
            if (/^[0-9]{4}[\s-]+[0-9]{4}$/.test(query)) {
                const [low, high] = query.split(/[\s-]+/).map(Number);
                if (isNaN(low) || isNaN(high) || low > high) return null;
                return song => {
                    const vintage = parseAnimeVintage(song.animeVintage);
                    return vintage !== null && vintage.year >= low && vintage.year <= high;
                };
            }
            return song => song.animeVintage && song.animeVintage.toLowerCase().includes(query);
        }
        case "Rebroadcast":
            return song => Boolean(song.rebroadcast);
        case "Dub":
            return song => Boolean(song.dub);
        case "Correct":
            return song => song.correctGuess === true;
        case "Incorrect":
            return song => song.incorrectGuess === true;
    }
}

// Select a tab and show its matching section
function switchTab(tabKey) {
    closeCslMediaPopover();
    const $tabRoot = $("#cslgSettingsModal");
    $tabRoot.find(".tab").removeClass("selected");
    $tabRoot.find(".tabSection").hide();
    $tabRoot.find(`.tab[data-tab="${tabKey}"]`).addClass("selected");
    $tabRoot.find(`.tabSection[data-tab="${tabKey}"]`).show();
    editor.tab = tabKey;
    editor.refresh();
}

// === Media and AMQ song metadata ===

// Read a season and year from text or an AMQ localization object
function parseAnimeVintage(value) {
    let season;
    let year;
    if (typeof value === "string") {
        const match = /^([a-z]+)\s+(\d+)$/i.exec(value.trim());
        if (!match) return null;
        [, season, year] = match;
    }
    else {
        const key = value?.key;
        if (typeof key !== "string" || !key.startsWith(AMQ_VINTAGE_KEY_PREFIX)) return null;
        season = key.slice(AMQ_VINTAGE_KEY_PREFIX.length);
        year = value.data?.year;
    }

    season = season.toLowerCase();
    if (!Object.hasOwn(ANIME_VINTAGE_SEASON_ORDER, season)) return null;
    if (typeof year === "string" && /^\d+$/.test(year.trim())) year = Number(year);
    if (!Number.isSafeInteger(year) || year < 1) return null;
    return { season, year };
}

// Render a parsed vintage as season-and-year text
function formatAnimeVintageText(vintage) {
    if (!vintage) return null;
    const season = vintage.season[0].toUpperCase() + vintage.season.slice(1);
    return `${season} ${vintage.year}`;
}

// Build the localization key and year expected by AMQ
function createAmqVintage(value) {
    const vintage = parseAnimeVintage(value);
    if (!vintage) return null;
    return {
        key: AMQ_VINTAGE_KEY_PREFIX + vintage.season,
        data: { year: vintage.year }
    };
}

// Resolve bare filenames through AMQ and preserve full media URLs
function resolveCslMediaUrl(url) {
    url = cslMedia(url);
    if (/^[\w-]+\.[\w]{3,4}$/.test(url)) {
        return videoResolver.formatUrl(url, false);
    }
    return url;
}

// Format AMQ song types without adding a suffix for missing numbers
function formatSongType(type, number) {
    if (type === 1) return "OP" + (number ?? "");
    if (type === 2) return "ED" + (number ?? "");
    if (type === 3) return "IN";
    return "";
}

// VideoInfo payload for quiz next video info (guessMode required by MoeVideoPlayer.updatePlayMode)
function createCslVideoInfo(media) {
    const { audio, video480, video720, volume } = media;
    const levels = Object.fromEntries(CSL_MEDIA_QUALITIES.map(([quality], index) =>
        [quality, volume?.[index] ?? CSL.volumeFallback]));
    return {
        id: null,
        encrypted: false,
        guessMode: { song: true, tinyVideo: false, blurVideo: false },
        videoMap: {
            catbox: createCatboxLinkObject(audio, video480, video720)
        },
        videoVolumeMap: { catbox: levels }
    };
}

// Input 3 links, return formatted catbox link object
function createCatboxLinkObject(audio, video480, video720) {
    const links = {};
    for (const [quality, url] of [["0", audio], ["480", video480], ["720", video720]]) {
        const resolved = resolveCslMediaUrl(url);
        if (resolved) links[quality] = resolved;
    }
    return links;
}

// === Anime-list imports ===

// Input myanimelist username, return list of mal ids
async function getMalIdsFromMyanimelist(username) {
    const malIds = [];
    const statuses = [];
    if ($("#cslgListImportWatchingCheckbox").prop("checked")) {
        statuses.push("watching");
    }
    if ($("#cslgListImportCompletedCheckbox").prop("checked")) {
        statuses.push("completed");
    }
    if ($("#cslgListImportOnHoldCheckbox").prop("checked")) {
        statuses.push("on_hold");
    }
    if ($("#cslgListImportDroppedCheckbox").prop("checked")) {
        statuses.push("dropped");
    }
    if ($("#cslgListImportPlanningCheckbox").prop("checked")) {
        statuses.push("plan_to_watch");
    }
    if (!statuses.length) throw new Error("Select at least one list status");
    for (const status of statuses) {
        $("#cslgListImportStatus").text(`Retrieving Myanimelist: ${status}`);
        let nextPage = `https://api.myanimelist.net/v2/users/${username}/animelist?offset=0&limit=1000&nsfw=true&status=${status}`;
        while (nextPage) {
            const result = await fetchCslMalPage(nextPage);
            for (const anime of result.data) malIds.push(anime.node.id);
            nextPage = result.paging?.next || "";
        }
    }
    return malIds;
}

// Fetch one MAL page through Tampermonkey and retain provider error details
function fetchCslMalPage(url) {
    return new Promise((resolve, reject) => {
        GM_xmlhttpRequest({
            method: "GET", url, timeout: 25000,
            headers: { "Accept": "application/json", "X-MAL-CLIENT-ID": malClientId },
            onload: response => {
                try {
                    const json = JSON.parse(response.responseText);
                    if (response.status < 200 || response.status >= 300 || json.error || !Array.isArray(json.data)) {
                        throw new Error(json.message || json.error || `MAL HTTP ${response.status}`);
                    }
                    resolve(json);
                }
                catch (error) {
                    reject(error);
                }
            },
            onerror: () => reject(new Error("MAL request failed")),
            ontimeout: () => reject(new Error("MAL request timed out"))
        });
    });
}

// Input anilist username, return list of mal ids
async function getMalIdsFromAnilist(username) {
    const malIds = [];
    const statuses = [];
    let pageNumber = 1;
    let hasNextPage = true;
    if ($("#cslgListImportWatchingCheckbox").prop("checked")) {
        statuses.push("CURRENT");
    }
    if ($("#cslgListImportCompletedCheckbox").prop("checked")) {
        statuses.push("COMPLETED");
    }
    if ($("#cslgListImportOnHoldCheckbox").prop("checked")) {
        statuses.push("PAUSED");
    }
    if ($("#cslgListImportDroppedCheckbox").prop("checked")) {
        statuses.push("DROPPED");
    }
    if ($("#cslgListImportPlanningCheckbox").prop("checked")) {
        statuses.push("PLANNING");
    }
    if (!statuses.length) throw new Error("Select at least one list status");
    while (hasNextPage) {
        if (pageNumber % 29 === 0) {
            $("#cslgListImportStatus").text(`Large list: pausing 1 minute to avoid rate limit`);
            await new Promise(r => setTimeout(r, 60000));
        }
        $("#cslgListImportStatus").text(`Retrieving Anilist: page ${pageNumber}`);
        const data = await getAnilistData(username, statuses, pageNumber);
        if (data) {
            for (const item of data.mediaList) {
                if (item.media.idMal) {
                    malIds.push(item.media.idMal);
                }
            }
            if (data.pageInfo.hasNextPage) {
                pageNumber += 1;
            }
            else {
                hasNextPage = false;
            }
        }
        else {
            $("#cslgListImportStatus").text("Anilist API Error");
            hasNextPage = false;
        }
    }
    return malIds;
}

// Input username, status, and page number
async function getAnilistData(username, statuses, pageNumber) {
    const query = `query ($username: String!, $statuses: [MediaListStatus], $page: Int!) {
        Page(page: $page, perPage: 50) {
            pageInfo { hasNextPage }
            mediaList(userName: $username, type: ANIME, status_in: $statuses) { media { idMal } }
        }
    }`;
    const json = await fetchCslJson("https://graphql.anilist.co", {
        method: "POST", headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({ query, variables: { username, statuses, page: pageNumber } })
    });
    if (!json.data?.Page) throw new Error("AniList returned no list data");
    return json.data.Page;
}

// Stage every import batch before exposing a complete result to the editor
async function getSongListFromMalIds(malIds) {
    const ids = [...new Set(malIds)];
    const songs = [];
    for (let index = 0; index < ids.length; index += 500) {
        const segment = ids.slice(index, index + 500);
        const json = await fetchAnisongdb({ endpoint: "mal_ids_request", body: { mal_ids: segment } });
        songs.push(...json);
        $("#cslgListImportStatus").text(`Anime: ${Math.min(index + 500, ids.length)} / ${ids.length} | Songs: ${songs.length}`);
    }
    return songs;
}

// Release the import lock after success, failure, timeout, or malformed API data
async function startImport() {
    if (editor.importRunning) return;
    const source = $("#cslgListImportSourceSelect").val();
    const username = $("#cslgListImportUsernameInput").val().trim();
    editor.imported = [];
    $("#cslgListImportActionContainer").hide();
    $("#cslgImportAccount, #cslgImportAnimeCount").empty();
    if (!username) return $("#cslgListImportStatus").text("Input a username");
    if (source === "myanimelist" && !malClientId) return $("#cslgListImportStatus").text("Enter your MAL client ID in the Info tab");
    editor.importRunning = true;
    $("#cslgListImportStartButton").prop("disabled", true);
    $("#cslgImportAccount").text($("#cslgListImportSourceSelect option:selected").text() + " · " + username);
    try {
        const ids = source === "myanimelist" ? await getMalIdsFromMyanimelist(username) : await getMalIdsFromAnilist(username);
        editor.imported = await getSongListFromMalIds(ids);
        const count = editor.imported.length;
        $("#cslgListImportStatus").text(count + (count === 1 ? " song" : " songs"));
        $("#cslgImportAnimeCount").text("From " + new Set(ids).size + " anime");
        const date = new Date();
        const day = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
        editor.importFileName = `${username} ${source} ${day} song list.json`;
        if (editor.imported.length) $("#cslgListImportActionContainer").show();
    }
    catch (error) {
        $("#cslgListImportStatus").text(error.message);
        console.error("CSL import failed", error);
    }
    finally {
        $("#cslgListImportStartButton").prop("disabled", false);
        editor.importRunning = false;
    }
}

// === Persistence and styling ===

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

// Load validated preferences without changing runtime state
function loadSettings() {
    const settings = {
        showCSLMessages: true,
        malClientId: "",
        CSLButtonCSS: "calc(25% - 250px)",
        replacedAnswers: Object.create(null),
    };
    const savedSettings = readStorageObject("customSongListGame");

    if (typeof savedSettings.showCSLMessages === "boolean") {
        settings.showCSLMessages = savedSettings.showCSLMessages;
    }
    if (typeof savedSettings.malClientId === "string") {
        settings.malClientId = savedSettings.malClientId;
    }
    if (typeof savedSettings.CSLButtonCSS === "string" && savedSettings.CSLButtonCSS) {
        settings.CSLButtonCSS = savedSettings.CSLButtonCSS;
    }
    const savedAnswers = savedSettings.replacedAnswers;
    if (savedAnswers && typeof savedAnswers === "object" && !Array.isArray(savedAnswers)) {
        for (const [answer, replacement] of Object.entries(savedAnswers)) {
            if (typeof replacement === "string") settings.replacedAnswers[answer] = replacement;
        }
    }
    settings.hotKeys = savedSettings.hotKeys;
    return settings;
}

// Save settings
function saveSettings() {
    localStorage.setItem("customSongListGame", JSON.stringify({
        replacedAnswers,
        showCSLMessages,
        CSLButtonCSS,
        hotKeys: hotkeyController.bindings,
        malClientId
    }));
}

// Apply styles
function applyStyles() {
    let css = /*css*/ `
        :where(#cslgSettingsModal, #cslgSettingsModal *) {
            scrollbar-color: color-mix(in srgb, currentColor 35%, transparent) transparent;
            scrollbar-width: thin;
        }
        #cslgSettingsModal .tabContainer {
            display: flex;
            flex-wrap: wrap;
            height: auto;
            min-width: 0;
        }
        #cslgSettingsModal .tabContainer > button.tab {
            height: 27px;
            background: transparent;
            border: 0;
            padding-left: 0;
        }
        #cslgSettingsModal .tabContainer > button.tab:first-child {
            padding-left: 20px;
        }
        #cslgSettingsModal .tabContainer > button.tab > span {
            display: block;
            margin: 0 5px;
        }
        #lnCustomSongListButton {
            right: ${CSLButtonCSS};
            width: 80px;
        }
        #cslgSettingsModal .modal-dialog {
            width: 800px;
            max-width: calc(100% - 20px);
            margin-left: auto;
            margin-right: auto;
        }
        #cslgSettingsModal .modal-content {
            display: flex;
            flex-direction: column;
            max-height: calc(100vh - 60px);
        }
        #cslgSettingsModal .modal-header, #cslgSettingsModal .modal-footer {
            flex: none;
        }
        #cslgSettingsModal .modal-header {
            padding: 3px 0 0;
        }
        #cslgSettingsModal .modal-header .close {
            margin-right: 16px;
        }
        #cslgSettingsModal .modal-body, #cslgSettingsModal .modal-footer {
            padding: 12px;
        }
        #cslgSettingsModal .modal-body {
            --cslgDivider: 1px solid color-mix(in srgb, currentColor 9%, transparent);
            color: var(--textColor, #e6e6e6);
            overflow-y: auto;
        }
        #cslgSettingsModal .tabSection, .cslgSettingsStack, .cslgSettingsColumns {
            display: grid;
            grid-auto-columns: minmax(0, 1fr);
            gap: 12px;
        }
        .cslgSettingsColumns {
            grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
            align-items: start;
        }
        .cslgSettingsPanel {
            --cslgPanelHeader: var(--primaryColor, #1b1b1b);
            --cslgPanelBackground: color-mix(in srgb, var(--primaryColor), var(--secondaryColor));
            min-width: 0;
            overflow: hidden;
            background: var(--cslgPanelBackground, #333333);
            border-radius: 4px;
        }
        .cslgSettingsPanel > h4 {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 8px;
            margin: 0;
            padding: 9px 10px;
            background: var(--cslgPanelHeader);
            font-size: 14px;
            font-weight: 600;
        }
        .cslgSettingsPanel > h4 > i {
            opacity: 0.8;
        }
        #cslgInfoTab {
            width: 45px;
            margin-left: auto;
            margin-right: -7px;
        }
        .cslgInfoIdentity, .cslgInfoLinks, .cslgSettingsPanelRow {
            display: flex;
            align-items: center;
            gap: 8px;
        }
        .cslgInfoIdentity {
            flex-wrap: wrap;
            gap: 12px;
            padding: 14px;
        }
        .cslgInfoIdentity > i {
            padding: 10px;
            border-radius: 4px;
            background: color-mix(in srgb, var(--accentColor, #337ab7) 32%, transparent);
            color: var(--accentColorContrast, #80c7ff);
            font-size: 22px;
        }
        .cslgInfoIdentity strong {
            font-size: 18px;
            font-weight: 500;
        }
        .cslgInfoLinks {
            margin-left: auto;
            gap: 14px;
        }
        .cslgSettingsPanel > h4 small {
            margin-left: auto;
            line-height: 1.3;
            overflow-wrap: anywhere;
        }
        .cslgSettingsPanel small, .cslgSettingsPanel p {
            display: block;
            font-size: 12px;
            color: color-mix(in srgb, currentColor 82%, transparent);
        }
        .cslgSettingsPanel p {
            margin: 0;
            padding: 12px;
            font-size: 13px;
        }
        .cslgSettingsPanel label {
            margin: 0;
            font-weight: normal;
        }
        .cslgSettingsPanelRow, .cslgInfoField {
            padding: 12px;
            border-top: var(--cslgDivider);
        }
        .cslgSettingsPanelRow {
            justify-content: space-between;
            flex-wrap: wrap;
        }
        .cslgSettingsPanelRow:hover {
            background: color-mix(in srgb, currentColor 4%, transparent);
        }
        label.cslgSettingsPanelRow, #cslgSettingsModal .cslgSwitch {
            cursor: pointer;
        }
        #cslgSettingsModal .cslgSwitch {
            appearance: none;
            flex: 0 0 35px;
            height: 19px;
            margin: 0;
            padding: 3px;
            border: 0;
            border-radius: 12px;
            background: #686b6f;
        }
        #cslgSettingsModal .cslgSwitch::before {
            content: "";
            display: block;
            width: 13px;
            height: 13px;
            border-radius: 50%;
            background: white;
        }
        #cslgSettingsModal .cslgSwitch:checked {
            background: var(--accentColor, #337ab7);
        }
        #cslgSettingsModal .cslgSwitch:checked::before {
            margin-left: auto;
        }
        #cslgSettingsModal .cslgSwitch:is(:hover, :focus-visible) {
            outline: 2px solid var(--accentColorContrast, #80c7ff);
        }
        .cslgInfoField {
            display: grid;
            grid-template-columns: minmax(0, 1fr);
            gap: 8px;
        }
        .cslgSettingsPanel .form-control, #cslgHotkeyContainer .hk-input {
            background: rgba(0, 0, 0, 0.24);
            color: inherit;
            border-color: var(--secondaryColor, #666);
        }
        .cslgSettingsPanel option {
            background: var(--primaryColor, #303030);
            color: var(--textColor, #e6e6e6);
        }
        #cslgMalClientIdInput {
            max-width: 250px;
        }
        #cslgLobbyButtonOffsetInput {
            flex: 1 1 140px;
            min-width: 0;
        }
        @media (max-width: 360px) {
            .cslgInfoIdentity strong {
                font-size: 16px;
            }
            #cslgLobbyButtonOffsetInput {
                flex-basis: 100%;
            }
        }
        .cslgToolbar, .cslgActions, .cslgCheckGroup, #cslgSettingsModal .modal-footer {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 8px;
            min-width: 0;
        }
        .cslgToolbar, #cslgMergeActions .cslgActions {
            padding: 10px 12px;
        }
        #cslgMergeActions .cslgActions + .cslgActions {
            border-top: var(--cslgDivider);
        }
        .cslgToolbar > .form-control {
            flex: 1 1 130px;
            min-width: 0;
        }
        #cslgListImportSourceSelect {
            flex: none;
            width: auto;
        }
        .cslgCheckGroup {
            column-gap: 16px;
        }
        .cslgFlat, #cslgHotkeyContainer .hk-clear {
            padding: 0;
            border: 0;
            background: transparent;
            color: inherit;
            font: inherit;
            cursor: pointer;
        }
        .cslgSettingsPanel > h4 .cslgFlat, #cslgImportInfoButton, #cslgAnisongdbToggleFiltersButton {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            padding: 2px 4px;
            font-size: 13px;
            font-weight: 400;
        }
        .cslgFlat:disabled {
            opacity: .45;
            cursor: default;
        }
        .cslgFlat:enabled:is(:hover, :focus-visible), #cslgSongListModeSelect:is(:hover, :focus-visible) {
            color: var(--accentColorContrast, #80c7ff);
        }
        .cslgSettingsPanel .cslgClear:enabled:is(:hover, :focus-visible), #cslgHotkeyContainer .hk-clear:hover {
            color: #d9534f;
        }
        #cslgSettingsModal .cslgPush {
            margin-left: auto;
        }
        #cslgSettingsModal .modal-footer {
            justify-content: flex-end;
        }
        #cslgSettingsModal .modal-footer::before, #cslgSettingsModal .modal-footer::after {
            content: none;
        }
        #cslgQuizSummary {
            margin-right: auto;
            text-align: left;
        }
        #cslgInfoContainer .cslgSettingsColumns {
            align-items: stretch;
        }
        .cslgFields {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(min(100%, 120px), 1fr));
            gap: 12px;
            padding: 12px;
        }
        .cslgFields + .cslgFields {
            padding-top: 0;
        }
        .cslgFields .cslgCheckbox {
            align-self: end;
            min-height: 30px;
        }
        #cslgQuizDifficultyRangeInput {
            max-width: 120px;
        }
        #cslgAnswerEditor {
            overflow: visible;
        }
        #cslgAnswerEditor h4 {
            border-radius: 4px 4px 0 0;
        }
        #cslgAnswerEditor .cslgToolbar {
            align-items: flex-end;
        }
        #cslgAnswerEditor .cslgToolbar > i {
            margin-bottom: 8px;
            opacity: .8;
        }
        #cslgAnswerEditor .awesomplete {
            width: 100%;
        }
        #cslgAnswerProgress {
            margin: 0;
            height: 4px;
            border-radius: 0;
        }
        .cslgHint {
            font-size: 12px;
            opacity: .8;
        }
        #cslgListImportStatus {
            font-size: 16px;
            font-weight: 500;
            overflow-wrap: anywhere;
        }
        #cslgMergeBadge {
            font-size: .85em;
            opacity: .8;
        }
        #cslgSettingsModal .cslgField {
            display: flex;
            flex: 1 1 120px;
            flex-direction: column;
            gap: 4px;
            min-width: 0;
            margin: 0;
            font-weight: normal;
        }
        #cslgSettingsModal .cslgField > span {
            font-size: 12px;
            opacity: 0.8;
        }
        #cslgSettingsModal .cslgRowTitle {
            font-size: 13px;
            opacity: 0.8;
        }
        .cslgSettingsPanel .cslgCheckbox {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            font-size: 13px;
            cursor: pointer;
        }
        .cslgCheckbox input[type="checkbox"] {
            flex: none;
            width: 14px;
            height: 14px;
            margin: 0;
            accent-color: var(--accentColor, #337ab7);
        }
        .cslgFormRow {
            display: grid;
            grid-template-columns: 96px minmax(0, 1fr);
            align-items: center;
            gap: 6px 12px;
            padding: 9px 12px;
            border-top: var(--cslgDivider);
        }
        #cslgSongListModeSelect {
            padding: 0;
            background: transparent;
            border: 0;
            color: inherit;
            font-size: 14px;
            font-weight: 600;
            cursor: pointer;
        }
        #cslgSongListModeSelect:focus {
            outline: none;
            box-shadow: none;
        }
        .cslgSourceRow {
            display: flex;
            flex: 1 1 460px;
            flex-wrap: wrap;
            align-items: center;
            gap: 8px;
            min-width: 0;
        }
        .cslgInputGroup {
            display: flex;
            flex: 1 1 230px;
            min-width: 0;
        }
        #cslgFilterListRow .cslgInputGroup:first-child {
            flex: 0 1 auto;
        }
        .cslgInputGroup .form-control {
            min-width: 0;
            width: auto;
            padding-inline: 8px;
        }
        .cslgInputGroup input.form-control, #cslgPreviousGameSelect {
            flex: 1 1 0;
        }
        .cslgInputGroup > :not(:first-child) {
            margin-left: -1px;
            border-top-left-radius: 0;
            border-bottom-left-radius: 0;
        }
        .cslgInputGroup > :not(:last-child) {
            border-top-right-radius: 0;
            border-bottom-right-radius: 0;
        }
        .cslgInputGroup > :focus {
            z-index: 1;
        }
        #cslgFilterListMatchCaseCheckbox {
            appearance: none;
            flex: none;
            height: 34px;
            margin: 0 0 0 -1px;
            padding: 6px 10px;
            font-weight: bold;
            line-height: inherit;
            cursor: pointer;
        }
        #cslgFilterListMatchCaseCheckbox::before {
            content: "Aa";
        }
        #cslgFilterListMatchCaseCheckbox:checked {
            background: var(--accentColor, #337ab7);
            border-color: transparent;
            color: #fff;
            text-decoration: underline;
            text-underline-offset: 2px;
        }
        @media (max-width: 520px) {
            #cslgAnisongdbSearchRow {
                display: contents;
            }
            #cslgAnisongdbSearchRow .cslgInputGroup {
                order: 1;
                flex-basis: 100%;
            }
            #cslgAnisongdbToggleFiltersButton {
                margin-left: auto;
            }
            #cslgAnisongdbSearchButton span {
                display: none;
            }
        }
        #cslgFileUploadInput, #cslgSongListWarning:empty {
            display: none;
        }
        .cslgPlaylistPanel > h4 {
            position: relative;
            padding: 8px 12px;
        }
        .cslgPlaylistPanel:has(tbody:not(:empty)) > h4::after {
            content: "";
            position: absolute;
            inset: auto 12px 0;
            height: 1px;
            background: color-mix(in srgb, currentColor 20%, transparent);
        }
        #cslgSongListWarning {
            padding: 8px 12px;
            overflow-wrap: anywhere;
            background: var(--cslgPanelHeader);
            color: #f0ad4e;
        }
        #cslgSettingsModal .cslgGrip {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 6px;
            width: 100%;
            height: 30px;
            line-height: 1;
            cursor: grab;
            touch-action: none;
        }
        .cslgGrip::before {
            content: "";
            flex: 0 0 12px;
            height: 18px;
            background: radial-gradient(circle, currentColor 1.5px, transparent 1.8px) 0 0 / 6px 6px;
            opacity: .8;
        }
        .cslgGrip:focus-visible {
            outline: 2px solid var(--accentColorContrast, #80c7ff);
        }
        #cslgSettingsModal .cslgReordering {
            cursor: grabbing;
            user-select: none;
        }
        #cslgSettingsModal .cslgDragging {
            opacity: .5;
        }
        #cslgSettingsModal .cslgDropBefore td {
            box-shadow: inset 0 2px var(--accentColorContrast, #4497ea);
        }
        #cslgSettingsModal .cslgDropAfter td {
            box-shadow: inset 0 -2px var(--accentColorContrast, #4497ea);
        }
        #cslgSettingsModal .cslgReordering .cslgGrip {
            cursor: grabbing;
        }
        #cslgAnisongdbFilterOptions .cslgCreatorFilters {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 10px;
        }
        #cslgAnisongdbFilterOptions .cslgLimitField {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            margin: 0;
            font-size: 12px;
            font-weight: normal;
        }
        #cslgAnisongdbFilterOptions .cslgLimitField input {
            width: 54px;
        }
        .cslgPlaylistTable {
            display: flex;
            flex-direction: column;
            max-height: 400px;
        }
        /* Reserve the same gutter in both sections, but scroll only the songs. */
        .cslgPlaylistTable thead {
            flex: none;
            overflow: hidden;
            scrollbar-gutter: stable;
            background: var(--cslgPanelHeader);
        }
        .cslgPlaylistTable tbody {
            overflow-y: auto;
            scrollbar-gutter: stable;
        }
        .cslgPlaylistTable tr {
            display: table;
            width: 100%;
            table-layout: fixed;
        }
        .cslgAnswerScroll {
            max-height: 300px;
            overflow-y: auto;
        }
        .cslgPlaylistTable:has(tbody:empty), .cslgPlaylistTable:has(tbody tr) + p {
            display: none;
        }
        .cslgSettingsPanel table {
            width: 100%;
            text-align: left;
            color: inherit;
        }
        #cslgAnswerTable {
            table-layout: fixed;
        }
        .cslgSettingsPanel :is(th, td) {
            padding: 7px 6px;
            overflow-wrap: anywhere;
            vertical-align: middle;
            border-top: var(--cslgDivider);
        }
        .cslgPlaylistTable th {
            border-top: 0;
        }
        #cslgAnswerTable th {
            position: sticky;
            top: 0;
            z-index: 1;
            background: color-mix(in srgb, currentColor 4%, var(--cslgPanelBackground, #333333));
        }
        .cslgSettingsPanel th {
            font-size: 13px;
            font-weight: 600;
        }
        :where(.cslgPlaylistTable, #cslgAnswerTable) tbody tr:nth-child(even) {
            background: color-mix(in srgb, currentColor 2%, transparent);
        }
        .cslgSettingsPanel tbody tr:hover {
            background: color-mix(in srgb, currentColor 6%, transparent);
        }
        @media (max-width: 600px) {
            .cslgFormRow {
                grid-template-columns: minmax(0, 1fr);
            }
            #cslgAnswerEditor .cslgToolbar > i {
                display: none;
            }
            #cslgAnswerEditor .cslgField {
                flex-basis: 100%;
            }
        }
        #cslgSettingsModal .cslgPlaylistTable .number {
            width: 64px;
            text-align: center;
            white-space: nowrap;
            font-variant-numeric: tabular-nums;
        }
        #cslgSettingsModal .cslgPlaylistTable .difficulty {
            width: 48px;
            text-align: center;
            font-variant-numeric: tabular-nums;
        }
        #cslgSettingsModal .cslgPlaylistTable .action {
            width: 93px;
        }
        #cslgMergedSongListTable .action {
            width: 68px;
        }
        #cslgSettingsModal .cslgTableDetail {
            font-size: 12px;
            font-weight: normal;
            opacity: .8;
        }
        .cslgPlaylistTable th .cslgTableDetail {
            display: inline-block;
            margin-inline-start: 12px;
        }
        @media (max-width: 560px) {
            .cslgPlaylistTable th .cslgTableDetail {
                display: block;
                margin-inline-start: 0;
            }
        }
        .cslgSortButton:focus:not(:focus-visible) {
            outline: none;
            box-shadow: none;
        }
        .cslgSortCaret {
            margin-left: 3px;
        }
        #cslgSettingsModal .cslgRowActions {
            display: flex;
            align-items: center;
            justify-content: flex-end;
        }
        .cslgRowActions button {
            width: 26px;
            height: 26px;
            font-size: 14px;
        }
        #cslgSettingsModal .cslgMergeSongButton:is(:hover, :focus-visible, :disabled) {
            color: var(--successColor, #5cb85c);
            opacity: 1;
        }
        #cslgSettingsModal .cslgRemoveSongButton:is(:hover, :focus-visible) {
            color: #d9534f;
        }
        #cslgSettingsModal .cslgMediaPopover {
            max-width: min(280px, calc(100vw - 24px));
        }
        #cslgSettingsModal .cslgMediaLinks {
            display: grid;
            grid-template-columns: max-content minmax(0, 1fr);
            gap: 4px 10px;
            overflow-wrap: anywhere;
        }
        @media (max-width: 480px) {
            #cslgSettingsModal .cslgPlaylistTable :is(th, td) { padding-inline: 3px; }
            #cslgSettingsModal .cslgPlaylistTable .number { width: 56px; font-size: 12px; }
            #cslgSettingsModal .cslgPlaylistTable .difficulty { width: 34px; }
            #cslgSettingsModal .cslgPlaylistTable .action { width: 68px; }
            .cslgRowActions button { width: 20px; }
            .cslgFields { gap: 8px; }
        }
        #cslgAnswerTable tbody tr {
            cursor: pointer;
        }
        #cslgAnswerTable .oldName {
            padding-left: 12px;
        }
        #cslgAnswerTable .edit {
            width: 36px;
        }
        #cslgAnswerTable .cslgSelected {
            background: color-mix(in srgb, var(--accentColor, #337ab7) 24%, transparent);
            box-shadow: inset 3px 0 var(--accentColorContrast, #80c7ff);
        }
        #cslgAnswerTable .cslgResolved .newName {
            color: var(--successColor, #5cb85c);
        }
        #cslgAnswerTable .newName:empty::before {
            content: "Needs review";
        }
        #cslgAnswerTable .cslgWarning .newName, #cslgAnswerReview.cslgWarning {
            color: #f0ad4e;
        }
        #cslgHotkeyContainer td {
            padding: 7px 10px;
            font-size: 13px;
        }
        #cslgHotkeyContainer td:last-child {
            text-align: right;
            white-space: nowrap;
        }
        #cslgHotkeyContainer .hk-clear {
            padding: 4px 8px;
        }
        #cslgHotkeyContainer .hk-input {
            min-width: 68px;
            max-width: min(190px, 46vw);
            min-height: 27px;
            padding: 3px 8px;
            border: 1px solid var(--secondaryColor, #666);
            border-radius: 4px;
            font-size: 12px;
            white-space: normal;
            cursor: pointer;
        }
        #cslgHotkeyContainer .hk-input.unset {
            background: transparent;
            border-style: dashed;
            font-size: 0;
            opacity: .8;
        }
        #cslgHotkeyContainer .hk-input.unset::after {
            content: "Bind";
            font-size: 12px;
        }
        #cslgHotkeyContainer .hk-input:is(:hover, .recording) {
            border-color: var(--accentColorContrast, #80c7ff);
            color: var(--accentColorContrast, #80c7ff);
            opacity: 1;
        }
    `;
    let style = document.getElementById("customSongListGameStyle");
    if (!style) {
        style = document.createElement("style");
        style.id = "customSongListGameStyle";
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

// Own cancellable work so callbacks cannot survive a stopped session or phase
class CslScope {
    // Accept a replaceable clock for deterministic lifecycle tests
    constructor(clock = globalThis) {
        this.clock = clock;
        this.timers = new Set();
        this.closed = false;
    }

    // Run a callback only while this scope remains alive
    after(delay, callback) {
        if (this.closed) return;
        const timer = this.clock.setTimeout(() => {
            this.timers.delete(timer);
            if (!this.closed) callback();
        }, delay);
        this.timers.add(timer);
        return timer;
    }

    // Cancel every outstanding callback and permanently close the scope
    close() {
        this.closed = true;
        for (const timer of this.timers) this.clock.clearTimeout(timer);
        this.timers.clear();
    }
}

// Look up AMQ file volumes ahead of playback without waiting at round transitions
class CslVolumeLookup {
    constructor(cache, clock = globalThis) {
        this.cache = cache;
        this.clock = clock;
        this.completed = new Set();
        this.timedOut = new Set();
        this.listener = new Listener("get song extended info", payload => this.receive(payload));
    }

    // Keep the queue limited to the next few songs in the selected plan
    prefetch(songs) {
        this.upcoming = songs;
        this.requestNext();
    }

    // Match each format independently, sharing measurements only across identical AMQ files
    get(song) {
        const levels = CSL_MEDIA_QUALITIES.map(([, field]) =>
            song[field] ? this.cache.get(cslPlaylistMediaKey(song[field])) ?? null : null);
        return levels.some(level => level !== null) ? levels : null;
    }

    // Take a fixed copy for playback and exclude this occurrence from future retries
    take(song) {
        this.upcoming = this.upcoming.filter(entry => entry !== song);
        return this.get(song);
    }

    // Only the first song may wait for its own pending measurement
    waitForFirst(song, remaining, ready) {
        if (this.pending !== song || remaining <= 0) return ready();
        this.onReady = ready;
        this.startupTimer = this.clock.setTimeout(() => this.releaseStartup(), remaining);
    }

    // Start buffering exactly once on a reply or when the startup budget expires
    releaseStartup() {
        if (!this.onReady) return;
        this.clock.clearTimeout(this.startupTimer);
        const ready = this.onReady;
        this.onReady = null;
        ready();
    }

    // AMQ returns one preview measurement. Prefer fresh lookups over a second attempt
    requestNext() {
        if (this.pending) return;
        const eligible = this.upcoming.filter(song => {
            if (!song.annSongId || this.completed.has(song.annSongId)) return false;
            const keys = CSL_MEDIA_QUALITIES.map(([, field]) => song[field] && cslPlaylistMediaKey(song[field]));
            const preview = keys.findLast(key => key?.startsWith("amq:"));
            return preview && !this.cache.has(preview);
        });
        const song = eligible.find(entry => !this.timedOut.has(entry.annSongId)) ?? eligible[0];
        if (!song) return;
        const { annSongId } = song;
        this.pending = song;
        this.listener.bindListener();
        this.timeout = this.clock.setTimeout(() => {
            console.debug("CSL volume lookup timed out", annSongId);
            this.finishRequest(true);
        }, CSL.volumeLookupTimeout);
        try {
            socket.sendCommand({ type: "library", command: "get song extended info", data: { annSongId, includeFileNames: true } });
        }
        catch (error) {
            console.debug("CSL volume lookup failed", annSongId, error);
            this.finishRequest();
        }
    }

    // Match the preview's measurement to its file before caching it
    receive(payload) {
        if (!this.pending || payload?.annSongId !== this.pending.annSongId) return;
        if (cslValidFileVolume(payload.meanVolume)) {
            const qualities = Object.keys(payload.fileNameMap ?? {}).map(Number).filter(Number.isFinite);
            const preview = qualities.length ? payload.fileNameMap[Math.max(...qualities)] : payload.fileName;
            const file = cslMedia(preview);
            if (file) {
                const key = cslPlaylistMediaKey(file);
                if (key.startsWith("amq:")) this.cache.set(key, payload.meanVolume);
            }
        }
        this.finishRequest();
    }

    // Retry a timeout once, but treat a reply without a measurement as conclusive
    finishRequest(timedOut = false) {
        this.clock.clearTimeout(this.timeout);
        const { annSongId } = this.pending;
        if (timedOut && !this.timedOut.has(annSongId)) this.timedOut.add(annSongId);
        else this.completed.add(annSongId);
        this.pending = null;
        this.releaseStartup();
        this.requestNext();
    }

    // Discard queued work and detach the listener when the quiz stops
    close() {
        this.clock.clearTimeout(this.timeout);
        this.clock.clearTimeout(this.startupTimer);
        this.onReady = null;
        this.pending = null;
        this.upcoming = [];
        this.listener.unbindListener();
    }
}

// Carry bounded, repairable logical messages over AMQ's existing room chat
class CslTransport {
    // Inject chat delivery and scheduling rather than depending on AMQ globals
    constructor({ name, send, receive, allow, warning, progress = () => {}, canSend = () => true, clock = globalThis, now = cslNow, spacing = CSL.sendSpacing }) {
        Object.assign(this, { name, sendFrame: send, receiveMessage: receive, allow, warning, progress, canSend, clock, now, spacing });
        this.scope = new CslScope(clock);
        this.queue = [];
        this.cache = new Map();
        this.incoming = new Map();
        this.completed = new Map();
        // Reloads sharing a room and username should not repeat the previous sender's IDs
        this.serial = crypto.getRandomValues(new Uint32Array(1))[0] & CSL.maxMessageId;
        this.sending = false;
        this.tick();
    }

    // Fill chat frames with fixed-width headers and omit fragment fields when unnecessary
    frames(session, id, round, type, value) {
        const large = CSL_PROTOCOL[type].large;
        const limit = large ? CSL.maxResultFragments : CSL.maxFragments;
        const digits = large ? 2 : 1;
        const encoded = cslEncode(cslPack(type, value), large ? CSL.maxResultBytes : CSL.maxBytes);
        const singleHeader = cslFrameHeader(session, id, round, type, false);
        if (singleHeader.length + encoded.length <= CSL.frameLength) return [singleHeader + encoded];
        const prefix = cslFrameHeader(session, id, round, type, true);
        const capacity = CSL.frameLength - prefix.length - digits;
        const count = Math.ceil(encoded.length / capacity);
        if (count > limit) throw new Error("Too many CSL fragments");
        const frames = [];
        for (let index = 0; index < count; index++) {
            const header = prefix + chatCodec.encodeInteger((count - 1) * limit + index, digits);
            frames.push(header + encoded.slice(index * capacity, (index + 1) * capacity));
        }
        return frames;
    }

    // Queue one message atomically and retain its fragments for bounded repair
    send(session, round, type, value, priority = 2, done = () => { }, replaceKey = "") {
        if (this.scope.closed || !this.canSend({ session, type })) return;
        this.serial = this.serial % CSL.maxMessageId + 1;
        const id = this.serial;
        const frames = this.frames(session, id, round, type, value);
        if (replaceKey) this.queue = this.queue.filter(item => item.replaceKey !== replaceKey);
        if (type === CSL_MESSAGE.COLLECT || type === CSL_MESSAGE.RESULT) {
            const stale = type === CSL_MESSAGE.COLLECT ? CSL_MESSAGE.COMMIT_ACK : CSL_MESSAGE.REVEAL_ACK;
            this.queue = this.queue.filter(item => item.type !== stale || item.session !== session || item.round !== round);
        }
        if (this.queue.length + frames.length > 2048) throw new Error("CSL chat queue is full");
        this.cache.set(`${session}:${id}`, { frames, type, time: this.now() });
        if (this.cache.size > 256) this.cache.delete(this.cache.keys().next().value);
        frames.forEach((frame, index) => {
            this.queue.push({
                session, round, type, frame, priority, replaceKey,
                done: index === frames.length - 1 ? done : null
            });
        });
        this.pump();
        return id;
    }

    // Deliver at a bounded rate while preserving insertion order within priorities
    pump() {
        if (this.sending || !this.queue.length || this.scope.closed) return;
        this.queue = this.queue.filter(item => this.canSend(item));
        if (!this.queue.length) return;
        const scope = this.scope;
        this.sending = true;
        this.queue.sort((a, b) => a.priority - b.priority);
        const item = this.queue.shift();
        try {
            const sent = this.sendFrame(item.frame, item);
            if (sent !== false && item.done) item.done();
        }
        catch (error) {
            this.warning(`Chat delivery failed: ${error.message}`);
        }
        scope.after(this.spacing, () => {
            this.sending = false;
            this.pump();
        });
    }

    // Validate headers before allocating buffers or accepting any message payload
    receive(text, sender) {
        if (typeof sender !== "string") return;
        const parsed = cslParseFrame(text);
        if (!parsed) return;
        const { session, id, round, type, index, count, fragment } = parsed;
        const envelope = { session, id, round, type, sender };
        if (!this.allow(envelope)) return;
        const key = `${session}:${sender}:${id}`;
        if (this.completed.has(key)) return;
        let entry = this.incoming.get(key);
        if (!entry) {
            if (this.incoming.size >= CSL.maxAssemblies) return;
            entry = { ...envelope, count, parts: new Map(), time: this.now(), progress: this.now(), repair: 0 };
            this.incoming.set(key, entry);
        }
        const headerChanged = entry.count !== count || entry.type !== type || entry.round !== round;
        const fragmentChanged = entry.parts.has(index) && entry.parts.get(index) !== fragment;
        if (headerChanged || fragmentChanged) {
            this.incoming.delete(key);
            this.completed.set(key, this.now());
            return;
        }
        if (!entry.parts.has(index)) {
            entry.progress = this.now();
            entry.repair = 0;
            if (count > 1) this.progress(envelope);
        }
        entry.parts.set(index, fragment);
        if (entry.parts.size !== count) return;
        this.incoming.delete(key);
        this.completed.set(key, this.now());
        try {
            const encoded = Array.from({ length: count }, (_, part) => entry.parts.get(part)).join("");
            const value = cslUnpack(type, cslDecode(encoded, CSL_PROTOCOL[type].large ? CSL.maxResultBytes : CSL.maxBytes));
            if (!value) return;
            if (type === CSL_MESSAGE.REPAIR) this.repair(session, value);
            else this.receiveMessage(envelope, value);
        }
        catch (error) {
            this.warning(`Ignored invalid chat data: ${error.message}`);
        }
    }

    // Resend only requested fragments of an existing cached message
    repair(session, request) {
        if (!request || request.to !== this.name || !Array.isArray(request.missing) || request.missing.length > CSL.maxResultFragments) return;
        const cached = this.cache.get(`${session}:${request.id}`);
        if (!cached || (cached.lastRepair !== undefined && this.now() - cached.lastRepair < 1000)) return;
        cached.lastRepair = this.now();
        for (const index of new Set(request.missing)) {
            if (!Number.isInteger(index)) continue;
            const frame = cached.frames[index];
            if (!frame || this.queue.some(item => item.frame === frame) || this.queue.length >= 2048) continue;
            this.queue.push({ session, type: cached.type, frame, priority: 1 });
        }
        this.pump();
    }

    // Expire transfer state and ask for missing fragments without infinite retries
    tick() {
        const now = this.now();
        for (const [key, entry] of this.incoming) {
            if (!this.allow(entry) || now - entry.time > CSL.cacheTime || entry.repair >= 3) {
                this.incoming.delete(key);
                continue;
            }
            if (now - entry.progress > CSL.repairDelay * (entry.repair + 1)) {
                entry.repair++;
                const missing = Array.from({ length: entry.count }, (_, index) => index).filter(index => !entry.parts.has(index));
                this.send(entry.session, entry.round, CSL_MESSAGE.REPAIR, { to: entry.sender, id: entry.id, missing }, 1);
            }
        }
        for (const map of [this.cache, this.completed]) {
            for (const [key, value] of map) {
                const time = typeof value === "number" ? value : value.time;
                if (now - time > CSL.cacheTime) map.delete(key);
            }
        }
        this.scope.after(800, () => this.tick());
    }

    // A returning peer starts a new transport even if their username is unchanged
    forgetPeer(session, name) {
        const prefix = session + ":" + name + ":";
        for (const map of [this.incoming, this.completed]) {
            for (const key of map.keys()) if (key.startsWith(prefix)) map.delete(key);
        }
    }

    // Remove pending transfers when their session is no longer relevant
    cancel(session) {
        this.queue = this.queue.filter(item => item.session !== session);
        for (const map of [this.cache, this.incoming, this.completed]) {
            for (const key of map.keys()) if (key.startsWith(`${session}:`)) map.delete(key);
        }
    }

    // Discard every transfer and timer before using this transport in another room
    reset() {
        this.close();
        this.scope = new CslScope(this.clock);
        this.tick();
    }

    // Release all scheduler resources when the transport itself is discarded
    close() {
        this.scope.close();
        this.queue = [];
        this.cache.clear();
        this.incoming.clear();
        this.completed.clear();
        this.sending = false;
    }
}

// Track revisions, receipts, and verified answers for exactly one song
class CslAnswers {
    constructor(session) {
        this.session = session;
        this.commits = new Map();
        this.localAnswers = new Map();
        this.verified = {};
        this.revision = 0;
        this.ackRevision = 0;
        this.revealAckRevision = 0;
        this.sealed = false;
        this.frozen = false;
        this.cutoff = Infinity;
        this.pendingAck = false;
    }

    // Freeze local input once, allowing AMQ's normal auto-submit handler to run
    freeze() {
        const session = this.session;
        if (this.frozen) return;
        this.autoSubmitting = true;
        session.hooks.lock(session);
        this.autoSubmitting = false;
        this.frozen = true;
    }

    // Measure submission time within the current round's guess window
    answerTime() {
        const session = this.session;
        const elapsed = Math.round(session.now() - this.started) / 1000;
        return Math.max(0, Math.min(elapsed, session.config.guessTime + session.config.extraGuessTime));
    }

    // Store solo answers directly and commit multiplayer answers for later reveal
    async submit(answer) {
        const session = this.session;
        if ((session.phase !== "guessing" || this.frozen) && !this.autoSubmitting) return false;
        const player = session.self;
        if (!player?.connected || player.activeFrom > session.round || typeof answer !== "string") return false;
        if (new TextEncoder().encode(answer).length > 512) {
            session.hooks.warning("Answer is too long to send");
            return false;
        }
        if (session.solo) {
            const time = this.answerTime();
            this.verified[player.id] = { answer, time };
            session.hooks.answered(session, player.id, time);
            return true;
        }
        const round = session.round;
        const revision = ++this.revision;
        const secret = cslRandom(12);
        const record = { revision, answer, secret };
        this.localAnswers.set(revision, record);
        const hash = await cslCommitment(session.id, round, session.players.indexOf(player), revision, answer, secret);
        if (session.current.answers !== this || revision !== this.revision || !["guessing", "locking"].includes(session.phase)) return false;
        record.hash = hash;
        this.retryCommit(record, round);
        return true;
    }

    // Repair a wholly lost commitment as well as a partially received transfer
    retryCommit(record, round, attempt = 0) {
        const session = this.session;
        if (session.current.answers !== this || record.revision !== this.revision) return;
        if (this.ackRevision >= record.revision || !["guessing", "locking"].includes(session.phase) || attempt >= 3) return;
        session.send(CSL_MESSAGE.COMMIT, { revision: record.revision, hash: record.hash }, round, 0, () => { }, "answer");
        session.current.scope.after(700, () => this.retryCommit(record, round, attempt + 1));
    }

    // Retry a complete reveal until the host confirms it or collection ends
    retryReveal(record, round, attempt = 0) {
        const session = this.session;
        if (session.current.answers !== this || session.phase !== "collecting") return;
        if (this.resultStarted || this.revealAckRevision >= record.revision || attempt >= 3) return;
        session.send(CSL_MESSAGE.REVEAL, { revision: record.revision, answer: record.answer, secret: record.secret }, round, 0);
        session.current.scope.after(1000, () => this.retryReveal(record, round, attempt + 1));
    }

    // Verify a reveal against the commitment frozen before any answers were exposed
    async reveal(sender, value) {
        const session = this.session;
        if (!session.isHost || session.phase !== "collecting") return;
        if (!value || typeof value.answer !== "string" || !/^[a-f0-9]{24}$/.test(value.secret)) return;
        if (new TextEncoder().encode(value.answer).length > 512) return;
        const player = session.players.find(player => player.name === sender);
        const commit = this.commits.get(sender);
        const round = session.round;
        if (!player || !commit || commit.revision !== value.revision) return;
        if (this.verified[player.id]) {
            this.scheduleAck();
            return;
        }
        const hash = await cslCommitment(session.id, round, session.players.indexOf(player), value.revision, value.answer, value.secret);
        if (session.current.answers !== this || session.phase !== "collecting" || session.current.transitionPending || hash !== commit.hash) return;
        this.verified[player.id] = { answer: value.answer, time: commit.time };
        if (!this.missingReveals().length) session.finishRound();
        else this.scheduleAck();
    }

    // Resolve commitments still awaiting their matching answer reveal
    missingReveals() {
        const session = this.session;
        return [...this.commits.keys()].filter(name => {
            const player = session.players.find(player => player.name === name);
            return !this.verified[player.id];
        });
    }

    // Accept newer commitments and acknowledge identical retries from the sender
    receiveCommit(sender, player, round, value) {
        const session = this.session;
        if (!player || !player.connected || player.activeFrom > round || round !== session.round) return;
        if (this.sealed || !["guessing", "locking"].includes(session.phase) || session.now() >= this.cutoff) return;
        if (!Number.isInteger(value.revision) || value.revision <= 0 || value.revision > CSL.maxRevision) return;
        if (!/^[A-Za-z0-9_-]{43}$/.test(value.hash)) return;

        const previous = this.commits.get(sender);
        const newer = !previous || previous.revision < value.revision;
        const identical = previous && previous.revision === value.revision && previous.hash === value.hash;
        if (session.isHost && (newer || identical)) this.scheduleAck();
        if (previous && previous.revision >= value.revision) return;
        const time = this.answerTime();
        this.commits.set(sender, { revision: value.revision, hash: value.hash, time });
        session.hooks.answered(session, player.id, time);
    }

    // Read the latest accepted revision in each fixed roster slot
    revisions() {
        return this.session.players.map(player => this.commits.get(player.name)?.revision ?? 0);
    }

    // Start a fixed batching window on the first change, including an identical retry
    scheduleAck() {
        const session = this.session;
        if (this.pendingAck || session.current.transitionPending) return;
        this.pendingAck = true;
        session.current.scope.after(CSL.ackDelay, () => {
            this.pendingAck = false;
            if (!this.sealed && ["guessing", "locking"].includes(session.phase)) {
                session.send(CSL_MESSAGE.COMMIT_ACK, { revisions: this.revisions() }, session.round, 1, () => {}, "commitAck");
            }
            else if (session.phase === "collecting" && !session.current.transitionPending) {
                const verified = Array(Math.ceil(session.players.length / 8)).fill(0);
                session.players.forEach((player, index) => {
                    if (this.verified[player.id]) verified[index >> 3] |= 1 << (index & 7);
                });
                session.send(CSL_MESSAGE.REVEAL_ACK, { verified }, session.round, 1, () => {}, "revealAck");
            }
        });
    }

    // Close the commitment window before COLLECT can wait in the chat queue
    seal() {
        this.sealed = true;
        this.accepted = this.revisions();
        return this.accepted;
    }

    // Reveal exactly the revision the host accepted, even if a later edit was too late
    collect(commits) {
        const index = this.session.players.indexOf(this.session.self);
        const revision = commits[index];
        if (revision) {
            this.acceptedRevision = revision;
            this.ackRevision = Math.max(this.ackRevision, revision);
            const answer = this.localAnswers.get(revision);
            if (answer) this.retryReveal(answer, this.session.round);
            else this.session.hooks.warning("Your accepted answer could not be recovered");
        }
        else if (this.revision) this.session.hooks.warning("Your answer did not reach the host before guessing closed");
    }

    // Cumulative updates cannot undo an acknowledgment when delivered out of order
    acknowledge(type, value) {
        const players = this.session.players;
        const index = players.indexOf(this.session.self);
        if (index < 0) return;
        if (type === CSL_MESSAGE.COMMIT_ACK) {
            if (value.revisions.length !== players.length) return;
            const revision = value.revisions[index];
            if (this.localAnswers.has(revision)) this.ackRevision = Math.max(this.ackRevision, revision);
        }
        else if (this.acceptedRevision && Array.isArray(value.verified) && value.verified.length === Math.ceil(players.length / 8)
            && value.verified.every(byte => Number.isInteger(byte) && byte >= 0 && byte <= 255)
            && (value.verified[index >> 3] & (1 << (index & 7)))) {
            this.revealAckRevision = this.acceptedRevision;
        }
    }
}

// Dispose of all round-local state together, including timers spanning multiple phases
class CslRound {
    constructor(session, number) {
        this.number = number;
        this.phase = "starting";
        this.scope = new CslScope(session.clock);
        this.phaseScope = new CslScope(session.clock);
        this.answers = new CslAnswers(session);
        this.participants = new Set();
        this.votes = new Map();
        this.voteRevision = 0;
        this.result = null;
        this.bufferExpired = false;
        this.advanceRequested = false;
        this.transitionPending = false;
    }

    enter(phase) {
        this.phaseScope.close();
        this.phaseScope = new CslScope(this.scope.clock);
        this.phase = phase;
        this.transitionPending = false;
        this.votes.clear();
    }

    close() {
        this.scope.close();
        this.phaseScope.close();
        this.phase = "closed";
    }
}

// Handle recovery without replaying past songs or publishing hidden answers
class CslSessionSync {
    constructor(session) {
        this.session = session;
        this.lastSync = -Infinity;
        this.waitUntilRound = 1;
        this.pending = new Map();
        this.watch = new CslScope(session.clock);
        this.lastHost = session.now();
        this.lastPing = -Infinity;
        this.lastTransfer = -Infinity;
    }

    // Only fresh host traffic proves liveness. Partial results also extend the transfer deadline
    heard(type, round) {
        this.lastHost = this.session.now();
        if (type === CSL_MESSAGE.RESULT || type === CSL_MESSAGE.SNAPSHOT) this.lastTransfer = this.lastHost;
        // Once scoring has begun, resending reveals cannot affect the result
        if (type === CSL_MESSAGE.RESULT && round === this.session.round) this.session.current.answers.resultStarted = true;
    }

    // Check for a stalled phase and probe prolonged silence, including indefinite pauses
    arm() {
        const session = this.session;
        this.watch.close();
        this.watch = new CslScope(session.clock);
        if (session.isHost || ["closed", "finished", "stopping"].includes(session.phase)) return;
        const guess = (session.config.guessTime + session.config.extraGuessTime) * 1000;
        const reveal = session.config.fastSkip ? CSL.fastRevealTime : CSL.revealTime;
        const deadlines = {
            starting: CSL.bufferTime,
            guessing: Math.max(0, session.current.answers.started + guess - session.now()),
            locking: CSL.deliveryGrace,
            collecting: CSL.collectTime,
            revealing: session.paused && !session.current.result?.finished ? Infinity : reveal + CSL.bufferTime,
            waiting: session.paused ? Infinity : guess + CSL.collectTime + reveal + CSL.bufferTime
        };
        const deadline = session.now() + deadlines[session.phase] + CSL.watchdogGrace;
        const watch = this.watch;
        let probeAt = 0;
        const check = () => {
            const now = session.now();
            const expires = Math.max(deadline, this.lastTransfer + CSL.watchdogGrace);
            if (now >= expires || (probeAt && this.lastHost < probeAt && now - probeAt >= CSL.watchdogGrace)) {
                this.synchronize();
                watch.after(CSL.syncDelay, check);
                return;
            }
            const quiet = now - this.lastHost;
            if (quiet >= CSL.quietTime) {
                if (this.lastPing <= now - CSL.watchdogGrace) session.send(CSL_MESSAGE.PING, { q: session.applied });
                probeAt = now;
                watch.after(CSL.watchdogGrace, check);
            }
            else {
                probeAt = 0;
                watch.after(Math.min(expires - now, CSL.quietTime - quiet + Math.random() * 800), check);
            }
        };
        check();
    }

    // Keep later decisions until the missing controls arrive, falling back to a snapshot
    gap(type, round, value) {
        const session = this.session;
        if (session.isHost) return;
        const first = session.applied + 1;
        if (value.q - first >= CSL.replayWindow) return this.synchronize();
        this.pending.set(value.q, { type, round, value });
        if (this.replaying) return;
        this.replaying = true;
        const fallback = () => {
            if (!this.replaying) return;
            if (session.now() - this.lastTransfer < CSL.replayDelay) {
                this.replayTimer = session.clock.setTimeout(fallback, CSL.replayDelay);
                return;
            }
            this.replaying = false;
            this.synchronize();
        };
        this.replayTimer = session.clock.setTimeout(fallback, CSL.replayDelay);
        session.send(CSL_MESSAGE.REPLAY, { first, last: value.q - 1 }, session.round, 1);
    }

    // Drain a contiguous prefix after a replay or a snapshot supersedes part of the gap
    drain() {
        const session = this.session;
        for (const q of this.pending.keys()) if (q <= session.applied) this.pending.delete(q);
        if (!this.pending.size) {
            this.replaying = false;
            session.clock.clearTimeout(this.replayTimer);
            return;
        }
        const next = this.pending.get(session.applied + 1);
        if (next) session.receiveControl(next.type, next.round, next.value);
    }

    // Replay authoritative controls under new transport IDs without advancing host sequence
    replay({ first, last }) {
        const session = this.session;
        if (!session.isHost || !Number.isSafeInteger(first) || !Number.isSafeInteger(last)
            || first < 1 || last < first || last > session.applied || last - first >= CSL.replayWindow) return;
        for (let q = first; q <= last; q++) {
            const entry = session.history.get(q);
            if (!entry || session.now() - entry.sent < CSL.replayDelay) continue;
            entry.sent = session.now();
            session.send(entry.type, entry.payload, entry.round, 1);
        }
    }

    // Dispose of recovery timers even if the quiz ends with a pending gap
    close() {
        this.watch.close();
        this.session.clock.clearTimeout(this.replayTimer);
        this.pending.clear();
    }

    // Produce a bounded snapshot without exposing unrevealed titles or answers
    snapshot(to, nonce, isPlayer) {
        const session = this.session;
        if (!session.isHost || session.phase === "stopping") return;
        const player = session.players.find(player => player.name === to);
        if (isPlayer && player && !player.connected) {
            player.connected = true;
            if (player.score > 0) player.eliminated = null;
            player.activeFrom = session.phase === "buffering" ? session.round : session.round + 1;
            session.publish(CSL_MESSAGE.CONNECTION, { index: session.players.indexOf(player), connected: true, activeFrom: player.activeFrom });
        }
        const result = session.phase === "revealing" ? { song: session.current.result.song, finished: session.current.result.finished } : null;
        const players = result ? session.players : session.players.map(({ answer, correct, time, ...player }) => player);
        session.send(CSL_MESSAGE.SNAPSHOT, {
            to, nonce, config: session.config, players, q: session.applied, phase: session.phase,
            media: [...session.media].filter(([round]) => round >= session.round).map(([round, media]) => [round, media]),
            ...(result ? { result } : {}),
            ...(session.phase === "collecting" ? { commits: session.current.answers.accepted } : {}),
            paused: session.paused, ranks: session.phase === "finished" ? cslStandings(session.players, session.config.scoreType) : null
        }, session.round, 2);
    }

    // Preserve an ongoing round during sync while keeping late arrivals at a round boundary
    restore(snapshot, round) {
        const session = this.session;
        if (snapshot.q < session.applied || round < session.round || session.phase === "finished") return;
        const reveal = snapshot.result && round === session.playedRound;
        const ongoing = round === session.playedRound && ["guessing", "locking", "collecting"].includes(session.phase)
            && ["guessing", "locking", "collecting"].includes(snapshot.phase);
        const alreadyRevealed = session.phase === "revealing";
        if (reveal) session.current.answers.freeze();
        session.applied = snapshot.q;
        session.players = cslClone(snapshot.players);
        session.useRound(round);
        session.paused = snapshot.paused;
        if (!ongoing) session.current.enter(reveal ? "revealing" : "waiting");
        this.waitUntilRound = ongoing || snapshot.phase === "buffering" ? round : round + 1;
        if (reveal) {
            session.current.result = { ...snapshot.result, players: session.players };
            if (!alreadyRevealed) session.hooks.result(session, session.current.result);
        }
        else if (ongoing) {
            if (snapshot.phase === "locking" && session.phase === "guessing") session.beginLocking();
            if (snapshot.phase === "collecting") session.beginCollection(snapshot.commits);
        }
        else session.hooks.restore(session);
        session.hooks.pause(session);
        for (const [mediaRound, media] of snapshot.media) {
            if (mediaRound >= this.waitUntilRound && !session.media.has(mediaRound)) {
                session.media.set(mediaRound, media);
                session.hooks.prepare(session, mediaRound, media);
            }
        }
        if (snapshot.ranks) {
            session.showFinalStandings(snapshot.ranks);
        }
        this.heard(CSL_MESSAGE.SNAPSHOT);
        this.arm();
        this.drain();
    }

    // Ask the host for fresh state, limiting requests during a prolonged outage
    synchronize() {
        const session = this.session;
        if (session.isHost || session.now() - this.lastSync < 4000) return;
        this.lastSync = session.now();
        session.hooks.sync(session);
    }
}

// Drive solo and multiplayer through the same host-authoritative round lifecycle
class CslSession {
    // Receive immutable quiz inputs and environment-specific presentation hooks
    constructor({ id, name, host, config, roster, plan = [], solo = false, volumeLookup, emit, hooks, clock = globalThis, now = cslNow }) {
        Object.assign(this, { id, name, host, solo, volumeLookup, emit, hooks, clock, now });
        this.config = cslClone(config);
        this.plan = cslClone(plan);
        this.players = roster.map(player => ({
            ...player,
            score: config.scoreType === 4 ? config.lives : 0,
            correctGuesses: 0,
            reviveScore: 0,
            eliminated: null,
            connected: true,
            activeFrom: 1
        }));
        this.current = new CslRound(this, 0);
        this.sync = new CslSessionSync(this);
        this.playedRound = 0;
        this.history = new Map();
        this.sequence = 0;
        this.applied = 0;
        this.media = new Map();
        this.readiness = new Map();
        this.paused = false;
        this.requestedPause = null;
    }

    // Identify the sole authority for transitions and scoring
    get isHost() {
        return this.name === this.host;
    }

    // Resolve the local participant without accepting player IDs from chat payloads
    get self() {
        return this.players.find(player => player.name === this.name);
    }

    // Select participants eligible for this round and its readiness/skip votes
    active() {
        return this.players.filter(player => player.connected && player.activeFrom <= this.round);
    }

    // Start presentation once and announce a new host session to the room
    start(announce = false) {
        this.hooks.start(this);
        this.sync.arm();
        if (!announce) return;
        const deadline = this.now() + CSL.volumeStartupTimeout;
        this.volumeLookup?.prefetch(this.plan.slice(0, CSL.volumeLookAhead));
        const roster = this.players.map(({ id, name }) => ({ id, name }));
        this.send(CSL_MESSAGE.BEGIN, { config: this.config, roster }, 0, 0, () => {
            if (this.phase !== "starting") return;
            if (!this.volumeLookup) return this.buffer(1);
            this.volumeLookup.waitForFirst(this.plan[0], deadline - this.now(), () => this.buffer(1));
        });
    }

    // Route one logical message through the injected network or solo loopback
    send(type, value, round = this.round, priority = 1, done = () => { }, replaceKey = "") {
        if (this.phase === "closed" || (this.phase === "stopping" && type !== CSL_MESSAGE.STOP)) return;
        try {
            return this.emit(this.id, round, type, value, priority, done, replaceKey);
        }
        catch (error) {
            this.hooks.warning(error.message);
            if (this.isHost && type !== CSL_MESSAGE.STOP) this.stop();
            else this.hooks.end(this);
        }
    }

    // Broadcast an ordered host decision and apply it locally after it is sent
    publish(type, value = {}, round = this.round) {
        if (!this.isHost || this.phase === "closed" || this.phase === "stopping") return;
        if (!cslValidControl(type, value, this.players, this.config)) {
            this.hooks.warning("Unable to publish invalid quiz state (" + type + ")");
            this.stop();
            return;
        }
        const payload = { ...value, q: ++this.sequence };
        this.send(type, payload, round, 0, () => {
            if (this.phase === "closed" || this.phase === "stopping") return;
            if (!this.solo) {
                this.history.set(payload.q, { type, round, payload, sent: -Infinity });
                if (this.history.size > CSL.replayWindow) this.history.delete(this.history.keys().next().value);
            }
            this.receive({ session: this.id, sender: this.host, round, type }, payload);
        });
    }

    get round() {
        return this.current.number;
    }

    get phase() {
        return this.current.phase;
    }

    // Keep the prepared round when PLAY follows a local buffer or recovery
    useRound(round) {
        if (this.round === round) return;
        this.current.close();
        this.current = new CslRound(this, round);
    }

    // Send only media information before guessing, keeping titles on the host
    prepare(round) {
        if (!this.isHost || round > this.config.totalSongs || this.media.has(round)) return;
        const song = this.plan[round - 1];
        const media = {
            audio: song.audio, video480: song.video480, video720: song.video720, sample: song.sample,
            volume: this.volumeLookup?.take(song) ?? null
        };
        this.media.set(round, media);
        this.hooks.prepare(this, round, media);
        this.send(CSL_MESSAGE.PREPARE, media, round, 2);
    }

    // Wait a bounded time for preparation, then continue even when media fails
    buffer(round) {
        if (!this.isHost || this.phase === "closed" || this.phase === "stopping") return;
        this.useRound(round);
        this.current.enter("buffering");
        this.hooks.buffer(this);
        this.current.phaseScope.after(CSL.bufferTime, () => {
            const status = this.readiness.get(round) || new Map();
            const missing = this.active().filter(player => !status.has(player.name));
            if (missing.length) this.hooks.warning(`Song ${round}: continuing without ${missing.map(player => player.name).join(", ")} (loading timed out)`);
            this.current.bufferExpired = true;
            this.maybePlay();
        });
        this.prepare(round);
        if (!this.solo && this.phase === "buffering") {
            const retry = () => {
                if (this.current.bufferExpired || this.current.transitionPending) return;
                const status = this.readiness.get(round);
                const targets = this.active().filter(player => player !== this.self && !status?.has(player.name))
                    .map(player => this.players.indexOf(player));
                if (!targets.length) return;
                this.send(CSL_MESSAGE.PREPARE, { ...this.media.get(round), targets }, round, 2, () => {}, "prepareRetry");
                this.current.phaseScope.after(CSL.prepareRetry, retry);
            };
            this.current.phaseScope.after(CSL.prepareRetry, retry);
        }
        this.maybePlay();
    }

    // Start exactly once when everyone responds or the loading deadline expires
    maybePlay() {
        if (!this.isHost || this.phase !== "buffering" || this.paused || this.current.transitionPending) return;
        const status = this.readiness.get(this.round) || new Map();
        if (!this.current.bufferExpired && this.active().some(player => !status.has(player.name))) return;
        this.current.transitionPending = true;
        this.publish(CSL_MESSAGE.PLAY, {}, this.round);
    }

    // Report success or failure for the actual media round reported by AMQ
    ready(round, ok) {
        if (!Number.isInteger(round) || round < Math.max(1, this.round) || round > this.round + 1) return;
        if (!this.readiness.has(round)) this.readiness.set(round, new Map());
        const status = this.readiness.get(round);
        if (status.has(this.name) && status.get(this.name) === ok) return;
        status.set(this.name, ok);
        if (!ok) this.hooks.warning(`Song ${round}: media could not load; the game will continue`);
        if (!this.isHost && this.self?.connected) this.send(CSL_MESSAGE.READY, { ok }, round);
        this.maybePlay();
    }

    // Record one phase-specific skip vote from the local participant
    vote(enabled) {
        if (this.self?.connected && ["guessing", "revealing"].includes(this.phase)) {
            this.send(CSL_MESSAGE.SKIP, { phase: this.phase, enabled, revision: ++this.current.voteRevision });
        }
    }

    // Advance when every active player has voted for the current phase
    checkVotes() {
        if (!this.isHost) return;
        const active = this.active();
        if (!active.length || active.some(player => !this.current.votes.get(player.name)?.enabled)) return;
        if (this.phase === "guessing") this.lock();
        else if (this.phase === "revealing") this.advance();
    }

    // Stop guessing, then reserve a short window for in-flight commitments
    lock() {
        if (!this.isHost || this.phase !== "guessing" || this.current.transitionPending) return;
        this.current.transitionPending = true;
        this.current.answers.cutoff = Math.min(this.current.answers.cutoff, this.now() + CSL.deliveryGrace);
        this.current.answers.freeze();
        this.publish(CSL_MESSAGE.LOCK);
    }

    // Publish scores and song metadata together so they cannot arrive out of order
    finishRound() {
        if (!this.isHost || this.phase !== "collecting" || this.current.transitionPending) return;
        this.current.transitionPending = true;
        const missing = this.current.answers.missingReveals();
        if (missing.length) this.hooks.warning(`Missing answer reveals: ${missing.join(", ")}`);
        const song = this.plan[this.round - 1];
        const players = cslScore(this.players, this.current.answers.verified, song, this.config, this.round, this.current.participants);
        const publicSong = createCslResultSong(song);
        const living = players.filter(player => player.connected && player.score > 0);
        const lastSong = this.round === this.config.totalSongs;
        const livesFinished = this.config.scoreType === 4
            && (this.players.length === 1 ? living.length === 0 : living.length <= 1);
        const finished = lastSong || livesFinished;
        this.publish(CSL_MESSAGE.RESULT, { players, song: publicSong, finished });
    }

    // Finish the reveal while paused and defer the next round until the host resumes
    advance() {
        if (!this.isHost || this.phase !== "revealing" || this.current.transitionPending) return;
        this.current.advanceRequested = true;
        if (this.paused && !this.current.result.finished) return;
        this.current.transitionPending = true;
        if (this.current.result.finished) {
            this.publish(CSL_MESSAGE.FINAL, { places: cslPackPlaces(this.players, cslStandings(this.players, this.config.scoreType)) });
        }
        else {
            this.buffer(this.round + 1);
        }
    }

    // Use the latest requested pause state while a host update is still queued
    pause(paused) {
        if (!this.isHost || this.phase === "stopping" || this.phase === "closed") return false;
        const current = this.requestedPause ?? this.paused;
        paused ??= !current;
        if (paused === current) return false;
        this.requestedPause = paused;
        this.publish(CSL_MESSAGE.PAUSE, { paused });
        return true;
    }

    // Announce host-controlled return to the server's still-existing lobby
    stop() {
        if (!this.isHost) return this.hooks.warning("The host controls returning to the lobby; use Leave to exit");
        if (this.phase === "stopping" || this.phase === "closed") return;
        this.volumeLookup?.close();
        this.current.scope.close();
        this.current.enter("stopping");
        const payload = { q: ++this.sequence };
        // Repeat this terminal decision since there is no later packet to reveal a gap
        const sendStop = remaining => {
            this.send(CSL_MESSAGE.STOP, payload, this.round, 0, () => {
                if (remaining) this.current.phaseScope.after(250, () => sendStop(remaining - 1));
                else this.hooks.end(this);
            });
        };
        this.current.phaseScope.after(2000, () => this.hooks.end(this));
        sendStop(this.solo ? 0 : 2);
    }

    // Mark disconnected players so readiness and votes keep making progress
    disconnect(name) {
        const player = this.players.find(player => player.name === name);
        if (!this.isHost || !player?.connected) return;
        player.connected = false;
        for (const status of this.readiness.values()) status.delete(name);
        this.current.votes.delete(name);
        if (this.round) player.eliminated ??= this.round;
        this.publish(CSL_MESSAGE.CONNECTION, { index: this.players.indexOf(player), connected: false, activeFrom: player.activeFrom });
        this.maybePlay();
        this.checkVotes();
    }

    // Capture scoring participants before any gameplay callbacks can change connection state
    beginGuessing(round) {
        this.useRound(round);
        this.playedRound = round;
        this.current.participants = new Set(this.active().map(player => player.id));
        this.current.enter("guessing");
        this.current.answers.started = this.now();
        const duration = (this.config.guessTime + this.config.extraGuessTime) * 1000;
        this.current.answers.cutoff = this.current.answers.started + duration + CSL.deliveryGrace;
        this.hooks.play(this);
        this.current.phaseScope.after(this.config.guessTime * 1000, () => {
            if (this.config.extraGuessTime) this.hooks.extra(this);
        });
        this.current.phaseScope.after(duration, () => {
            this.current.answers.freeze();
            this.lock();
        });
        if (this.isHost) {
            this.volumeLookup?.prefetch(this.plan.slice(round, round + CSL.volumeLookAhead));
            this.current.scope.after(100, () => this.prepare(round + 1));
        }
        for (const oldRound of this.media.keys()) if (oldRound < round) this.media.delete(oldRound);
        for (const oldRound of this.readiness.keys()) if (oldRound < round) this.readiness.delete(oldRound);
    }

    // Hold solo results for 500 ms or allow multiplayer commitments to finish arriving
    beginLocking() {
        this.current.answers.freeze();
        this.current.enter("locking");
        if (!this.isHost) return;
        const remaining = Math.max(0, this.current.answers.cutoff - this.now());
        this.current.phaseScope.after(this.solo ? CSL.soloAnswerDelay : remaining, () => {
            if (this.solo) this.beginCollection();
            else this.publish(CSL_MESSAGE.COLLECT, { commits: this.current.answers.seal() });
        });
    }

    // Score solo immediately after its delay or collect the frozen multiplayer reveals
    beginCollection(commits = []) {
        this.current.answers.freeze();
        this.current.enter("collecting");
        if (this.solo) {
            this.finishRound();
            return;
        }
        this.current.answers.collect(commits);
        if (this.isHost) this.current.phaseScope.after(this.current.answers.commits.size ? CSL.collectTime : 50, () => this.finishRound());
    }

    // Apply one authoritative round result and schedule the existing replay duration
    applyResults(value) {
        this.players = cslClone(value.players);
        this.current.result = value;
        const waiting = this.phase === "waiting" && this.playedRound !== this.round;
        if (!waiting) this.current.answers.freeze();
        this.current.enter(waiting ? "waiting" : "revealing");
        if (waiting) this.hooks.restore(this);
        else this.hooks.result(this, value);
        if (this.isHost) this.current.phaseScope.after(this.config.fastSkip ? CSL.fastRevealTime : CSL.revealTime, () => this.advance());
    }

    // Display final ranks and keep the automatic return-to-lobby delay
    showFinalStandings(ranks) {
        this.current.enter("finished");
        this.hooks.finish(this, ranks);
        const delay = this.config.fastSkip ? 4000 : 8000;
        if (this.isHost) this.current.phaseScope.after(delay, () => this.stop());
        else this.current.phaseScope.after(delay + 1500, () => this.hooks.end(this));
    }

    // Apply validated host decisions or participant requests exactly once
    receive(envelope, value) {
        if (this.phase === "closed" || this.phase === "stopping" || envelope.session !== this.id || !value || typeof value !== "object") return;
        const { sender, type, round } = envelope;
        const fromHost = sender === this.host;
        const player = this.players.find(player => player.name === sender);
        if (fromHost) this.sync.heard(type, round);
        if (type === CSL_MESSAGE.PING) {
            if (this.isHost && this.now() - this.sync.lastPing >= 1000) {
                this.send(CSL_MESSAGE.ANNOUNCE, { q: this.applied, phase: this.phase }, this.round, 1, () => {}, "announcement");
            }
            this.sync.lastPing = this.now();
            return;
        }
        if (type === CSL_MESSAGE.REPLAY) {
            this.sync.replay(value);
            return;
        }
        if (type === CSL_MESSAGE.ANNOUNCE) {
            if (fromHost && value.q > this.applied) this.sync.synchronize();
            return;
        }
        if (type === CSL_MESSAGE.PREPARE) {
            if (!fromHost || !(round >= this.sync.waitUntilRound && round >= this.round && round <= this.round + 1)) return;
            if (!cslValidMedia(value)) return;
            const { targets, ...media } = value;
            if (targets && (!Array.isArray(targets) || !targets.includes(this.players.indexOf(this.self)))) return;
            if (this.media.has(round)) {
                const status = this.readiness.get(round);
                if (targets && status?.has(this.name)) this.send(CSL_MESSAGE.READY, { ok: status.get(this.name) }, round);
                return;
            }
            this.media.set(round, media);
            this.hooks.prepare(this, round, media);
            return;
        }
        if (type === CSL_MESSAGE.READY) {
            if (!this.isHost || !player || typeof value.ok !== "boolean") return;
            if (!(round >= this.round && round <= this.round + 1)) return;
            if (!this.readiness.has(round)) this.readiness.set(round, new Map());
            this.readiness.get(round).set(sender, value.ok);
            if (!value.ok && sender !== this.name) {
                this.hooks.warning(`Song ${round}: ${sender} could not load media; continuing automatically`);
            }
            this.maybePlay();
            return;
        }
        if (type === CSL_MESSAGE.COMMIT) {
            this.current.answers.receiveCommit(sender, player, round, value);
            return;
        }
        if (type === CSL_MESSAGE.COMMIT_ACK || type === CSL_MESSAGE.REVEAL_ACK) {
            if (fromHost && round === this.round) this.current.answers.acknowledge(type, value);
            return;
        }
        if (type === CSL_MESSAGE.REVEAL) {
            if (round === this.round) this.current.answers.reveal(sender, value).catch(error => this.hooks.warning(error.message));
            return;
        }
        if (type === CSL_MESSAGE.SKIP) {
            if (!this.isHost || !player || !player.connected || !(player.activeFrom <= round)) return;
            if (round !== this.round || value.phase !== this.phase) return;
            if (typeof value.enabled !== "boolean" || !Number.isSafeInteger(value.revision)) return;
            if (value.revision <= (this.current.votes.get(sender)?.revision ?? 0)) return;
            this.current.votes.set(sender, value);
            this.checkVotes();
            return;
        }
        if (fromHost) this.receiveControl(type, round, value);
    }

    // Check phase and song boundaries before consuming the sequence number
    acceptsTransition(type, round) {
        const phases = CSL_PROTOCOL[type].phases;
        if (!phases) return true;
        if (!phases.includes(this.phase)) return false;
        if (type !== CSL_MESSAGE.PLAY) return round === this.round;
        if (round < this.sync.waitUntilRound || round > this.config.totalSongs || !this.media.has(round)) return false;
        if (round === this.round) return this.phase === "buffering" || this.phase === "waiting";
        return round === this.round + 1;
    }

    // Enforce host sequencing before applying a gameplay transition
    receiveControl(type, round, value) {
        if (!Number.isSafeInteger(value.q) || value.q <= this.applied) return;
        if (!CSL_PROTOCOL[type]?.sequenced) return;
        if (type === CSL_MESSAGE.STOP) {
            this.applied = value.q;
            this.hooks.end(this);
            return;
        }
        if (value.q !== this.applied + 1) return this.sync.gap(type, round, value);
        if (!this.acceptsTransition(type, round)) return this.sync.synchronize();
        if (type === CSL_MESSAGE.RESULT) {
            if (!Array.isArray(value.players) || value.players.length !== this.players.length || !value.song) return;
            const media = this.media.get(round);
            if (!media && this.phase !== "waiting") return this.sync.synchronize();
            const players = value.players.map((player, index) => ({
                ...player, id: this.players[index].id, name: this.players[index].name
            }));
            const song = { ...value.song };
            if (media) {
                for (const field of ["audio", "video480", "video720"]) song[field] = media[field];
            }
            value = { ...value, players, song };
        }
        if (!cslValidControl(type, value, this.players, this.config, this.phase === "waiting")) return;
        this.applied = value.q;
        this.applyControl(type, round, value);
        if (!this.isHost && type !== CSL_MESSAGE.CONNECTION) this.sync.arm();
        this.sync.drain();
    }

    // Apply one validated decision before considering any buffered successors
    applyControl(type, round, value) {
        if (type === CSL_MESSAGE.PAUSE) {
            this.paused = value.paused;
            this.hooks.pause(this);
            this.maybePlay();
            if (!this.paused && this.current.advanceRequested) this.advance();
            return;
        }
        if (type === CSL_MESSAGE.CONNECTION) {
            const target = this.players[value.index];
            target.connected = value.connected;
            target.activeFrom = value.activeFrom;
            if (!target.connected && round) target.eliminated ??= round;
            if (target.connected && target.score > 0) target.eliminated = null;
            this.maybePlay();
            this.checkVotes();
            return;
        }
        if (type === CSL_MESSAGE.PLAY) this.beginGuessing(round);
        else if (type === CSL_MESSAGE.LOCK && this.phase !== "waiting") this.beginLocking();
        else if (type === CSL_MESSAGE.COLLECT && this.phase !== "waiting") this.beginCollection(value.commits);
        else if (type === CSL_MESSAGE.RESULT) this.applyResults(value);
        else if (type === CSL_MESSAGE.FINAL) this.showFinalStandings(cslUnpackPlaces(this.players, value.places));
    }

    // Invalidate timers and asynchronous answer work when this quiz ends
    close() {
        this.volumeLookup?.close();
        this.sync.close();
        this.current.close();
    }
}

// Translate canonical session records into the existing AMQ quiz presentation
class CslAmqAdapter {
    // Retain the real server lobby independently of AMQ's temporary quiz view
    constructor(controller) {
        this.controller = controller;
        this.serverPlayers = new Map();
        this.presentPlayers = new Map();
        this.prepared = new Set();
    }

    // Copy lobby players before the native view transition removes them
    capture() {
        this.originalSettings = cslClone(lobby.settings);
        this.originalSolo = lobby.soloMode;
        this.originalSpectator = lobby.isSpectator;
        this.serverPlayers = new Map(Object.values(lobby.players).map(player => [player.name, {
            name: player.name, gamePlayerId: player.gamePlayerId, level: player.level,
            avatar: cslClone(player.avatarInfo), ready: player.ready, inGame: true,
            teamNumber: player.teamNumber, multipleChoice: false
        }]));
        this.presentPlayers = new Map(this.serverPlayers);
        this.prepared.clear();
    }

    // Build compact group and position maps only for avatars present on this client
    layout(session) {
        const ordered = cslStandings(session.players, session.config.scoreType)
            .map(rank => session.players.find(player => player.id === rank.id))
            .filter(player => quiz.players[player.id]);
        const groups = {};
        ordered.forEach((player, index) => {
            const group = Math.floor(index / 8) + 1;
            (groups[group] ||= []).push(player.id);
        });
        return { ordered, groups };
    }

    // Initialize the native quiz with supported scoring and independent settings
    start(session) {
        const settings = cslClone(this.originalSettings);
        settings.gameMode = this.originalSolo ? "Solo" : "Standard";
        settings.scoreType = session.config.scoreType;
        settings.lives = session.config.lives;
        settings.teamSize = 1;
        settings.showSelection = quiz.SHOW_SELECTION_IDS.AUTO;
        settings.numberOfSongs = session.config.totalSongs;
        settings.modifiers.fullSongRange = session.config.fullSongRange;
        settings.modifiers.skipGuessing = true;
        settings.modifiers.skipReplay = true;
        const players = session.players.flatMap((player, index) => {
            const info = this.presentPlayers.get(player.name);
            if (!info) return [];
            return [{
                name: player.name, level: info.level, gamePlayerId: player.id,
                avatarInfo: cslClone(info.avatar), host: player.name === session.host,
                score: player.score, correctGuesses: player.correctGuesses, inGame: player.connected,
                pose: 1, position: Math.floor(index / 8) + 1, positionSlot: index % 8,
                teamCaptain: null, teamNumber: null, teamPlayer: null
            }];
        });
        const groups = {};
        players.forEach((player, index) => (groups[Math.floor(index / 8) + 1] ||= []).push(player.gamePlayerId));
        const { settingStorage } = hostModal;
        const serializer = settingStorage.serilizer;
        const cslSerializer = Object.create(serializer);
        // AMQ's settings code can only store 1,295 songs. Keep the full quiz settings and omit an unencodable history code
        cslSerializer.encode = (gameSettings, ...args) => {
            try {
                return serializer.encode(gameSettings, ...args);
            }
            catch (error) {
                if (gameSettings !== settings) throw error;
                console.warn("CSL: Could not encode settings for Song History", error);
                return undefined;
            }
        };
        quiz.cslActive = true;
        const originalLobbySettings = lobby.settings;
        lobby.settings = settings;
        settingStorage.serilizer = cslSerializer;
        this.controller.synthetic = true;
        try {
            fireListener("Game Starting", {
                gameMode: settings.gameMode, showSelection: 1, groupSlotMap: groups, players,
                multipleChoice: false,
                quizDescription: {
                    quizId: session.config.quizId,
                    startTime: session.config.startTime,
                    roomName: this.originalSettings.roomName || "Custom Song List"
                }
            });
        }
        finally {
            settingStorage.serilizer = serializer;
            lobby.settings = originalLobbySettings;
            this.controller.synthetic = false;
        }
        if (viewChanger.getCurrentView() !== "quiz") throw new Error("AMQ could not open the custom quiz");
        quiz.fullSongRange = session.config.fullSongRange;
    }

    // Load the next AMQ player using a unique session-and-round media identity
    prepare(session, round, media) {
        if (this.prepared.has(round)) return;
        this.prepared.add(round);
        const videoInfo = createCslVideoInfo(media);
        videoInfo.id = `${session.id}:${round}`;
        fireListener("quiz next video info", {
            playLength: session.config.guessTime, playbackSpeed: 1,
            startPoint: media.sample, videoInfo, forceBuffering: this.prepared.size > 1
        });
        if (this.prepared.size === 1) fireListener("quiz ready", { numberOfSongs: session.config.totalSongs });
    }

    // Show normal buffering feedback while the host's loading deadline runs
    buffer(session) {
        fireListener("quiz waiting buffering", { firstSong: session.round === 1 });
    }

    // Render a normal guess phase using the canonical session settings
    play(session) {
        quiz.answerInput.active = !quiz.isSpectator;
        fireListener("play next song", {
            time: session.config.guessTime, extraGuessTime: session.config.extraGuessTime,
            songNumber: session.round, progressBarState: { length: session.config.guessTime, played: 0 },
            onLastSong: session.round === session.config.totalSongs, multipleChoiceNames: null
        });
    }

    // Let AMQ perform normal auto-submit and input disabling
    lock() {
        fireListener("guess phase over");
    }

    // Translate one normalized song consistently for solo and multiplayer
    songInfo(song) {
        return {
            animeNames: { english: song.animeEnglishName, romaji: song.animeRomajiName },
            artist: song.songArtist, artistInfo: song.artistInfo || { name: song.songArtist },
            arrangerInfo: song.arrangerInfo, composerInfo: song.composerInfo, songName: song.songName,
            videoTargetMap: { catbox: createCatboxLinkObject(song.audio, song.video480, song.video720) },
            type: song.songType, typeNumber: song.songTypeNumber, annId: song.annId, annSongId: song.annSongId,
            highRisk: 0,
            animeScore: null,
            animeType: escapeHtml(song.animeType),
            vintage: createAmqVintage(song.animeVintage) ?? { key: "avatar_lore.unknown", data: {} },
            animeDifficulty: song.songDifficulty, animeTags: song.animeTags.map(escapeHtml), animeGenre: song.animeGenre.map(escapeHtml),
            altAnimeNames: song.altAnimeNames, altAnimeNamesAnswers: song.altAnimeNamesAnswers,
            rebroadcast: song.rebroadcast, dub: song.dub,
            siteIds: { annId: song.annId, malId: song.malId, kitsuId: song.kitsuId, aniListId: song.aniListId }
        };
    }

    // Build the native result and scoreboard fields from one shared player model
    playerResults(session) {
        const { ordered, groups } = this.layout(session);
        const players = ordered.map((player, index) => {
            let pose = 6;
            if (player.correct) pose = 5;
            else if (player.answer) pose = 4;
            return {
                gamePlayerId: player.id,
                pose,
                correct: Boolean(player.correct),
                score: player.score,
                reviveScore: player.reviveScore,
                correctGuesses: player.correctGuesses,
                level: quiz.players[player.id].level,
                answerTimeing: player.time ?? session.config.guessTime + session.config.extraGuessTime,
                listStatus: null,
                showScore: null,
                position: Math.floor(index / 8) + 1,
                positionSlot: index % 8
            };
        });
        return { groups, players };
    }

    // Reveal answers and metadata atomically through the existing AMQ event API
    result(session, result) {
        const native = this.playerResults(session);
        fireListener("player answers", {
            answers: native.players.map(player => ({
                gamePlayerId: player.gamePlayerId,
                pose: player.pose, answer: session.players.find(entry => entry.id === player.gamePlayerId).answer
            })), progressBarState: null
        });
        fireListener("answer results", {
            players: native.players, songInfo: this.songInfo(result.song),
            groupMap: native.groups,
            progressBarState: {
                length: session.config.fastSkip ? CSL.fastRevealTime / 1000 : CSL.revealTime / 1000,
                played: 0
            },
            watched: false
        });
    }

    // Restore scores without inventing missing round history or replaying a song
    restore(session) {
        const native = this.playerResults(session);
        for (const player of session.players) {
            if (quiz.players[player.id]) quiz.players[player.id].state = { score: player.score, reviveScore: player.reviveScore, inGame: player.connected };
        }
        quiz.scoreboard.updateStandings(native.players, native.groups);
        quiz.infoContainer.setCurrentSongCount(session.round);
        quiz.answerInput.active = false;
        fireListener("quiz overlay message", "Waiting for Next Song");
    }

    // Present the same final ranking on every participant's client
    finish(session, ranks) {
        fireListener("quiz end result", { resultStates: ranks.map(rank => ({ gamePlayerId: rank.id, pose: 1, endPosition: rank.place })), progressBarState: null });
    }

    // Reconstruct the real server lobby using server membership and original IDs
    end() {
        const players = [...this.serverPlayers.values()];
        const spectators = gameChat.spectators.map(player => ({ name: player.name, gamePlayerId: null }));
        const ownPlayer = this.serverPlayers.get(selfName);
        const ownIsSpectator = !ownPlayer;
        quiz.cslActive = false;
        quiz.isSpectator = ownIsSpectator;
        fireListener("quiz over", {
            spectators, inLobby: true, settings: this.originalSettings, soloMode: this.originalSolo,
            inQueue: [], hostName: lobby.hostName, gameId: lobby.gameId, players, numberOfTeams: 0, teamFullMap: {}, songPool: {}
        });
        if (ownPlayer && !lobby.isHost) {
            lobby.isReady = ownPlayer.ready;
            lobby.updateMainButton();
        }
    }
}

// Bind a game event, optionally waiting for AMQ's synchronous handlers to finish
function bindGameListener(eventName, handler, { afterClient = false } = {}) {
    const callback = afterClient
        ? data => queueMicrotask(() => handler(data))
        : handler;

    new Listener(eventName, callback).bindListener();
}

// Integrate the editor, chat transport, and AMQ presentation without global quiz state
class CslController {
    // Keep long-lived integration resources separate from each disposable session
    constructor() {
        this.roomScope = new CslScope();
        this.roomId = lobby.gameId;
        this.session = null;
        this.discovery = null;
        this.adapter = new CslAmqAdapter(this);
        this.lastEndedSession = null;
        this.syncNonce = "";
        this.lastSyncSent = -Infinity;
        this.joiningAsPlayer = false;
        this.announcementPending = false;
        this.syncRequests = new Map();
        this.lobbyCommandIds = new Set();
        this.volumeCache = new Map();
    }

    // Install chat listeners and narrowly scoped native controls
    install() {
        installCslTextRendering();
        this.installChatVisibility();
        this.transport = new CslTransport({
            name: selfName,
            send: (frame, envelope) => this.transmit(frame, envelope), canSend: envelope => this.canSend(envelope),
            progress: envelope => this.transferProgress(envelope),
            receive: (envelope, value) => this.receive(envelope, value), allow: envelope => this.allow(envelope), warning: sendSystemMessage
        });
        this.bindRoomListeners();
        this.bindAutocompleteListeners();
        this.installNativeControls();
    }

    // Long snapshots can still be arriving before a spectator has an active session
    transferProgress({ sender, type, round }) {
        if (type === CSL_MESSAGE.SNAPSHOT) this.lastSnapshotFragment = cslNow();
        if (this.session && sender === this.session.host) this.session.sync.heard(type, round);
    }

    // Filter raw CSL traffic before AMQ formats and inserts chat rows
    installChatVisibility() {
        const chatMessage = gameChat.chatMessage;
        gameChat.chatMessage = function (message) {
            const text = message.message;
            if (!showCSLMessages && typeof text === "string" && text.startsWith(CSL.prefix)) {
                if (cslLobbyCommand(text) || cslParseFrame(text)) return;
            }
            return chatMessage.apply(this, arguments);
        };
    }

    // Keep server membership and chat events separate from simulated quiz state
    bindRoomListeners() {
        this.roomId = lobby.gameId;
        bindGameListener("game chat update", data => data.messages.forEach(message => this.chat(message)));
        bindGameListener("Game Chat Message", message => this.chat(message));
        for (const event of ["Join Game", "Spectate Game", "Host Game", "Host Custom Game"]) bindGameListener(event, data => {
            if (data.error) return;
            if (this.roomId !== data.gameId) this.lastEndedSession = null;
            this.dispose();
            this.roomId = data.gameId;
        });
        bindGameListener("quiz over", data => {
            this.roomId = data.gameId;
        });
        bindGameListener("Game Starting", () => { if (!this.synthetic) this.dispose(); });
        bindGameListener("Host Promotion", data => {
            this.lastEndedSession = null;
            this.discovery = null;
            if (!this.session) return;
            lobby.hostName = data.newHost;
            sendSystemMessage("Host changed; ending custom quiz");
            this.roomScope.after(0, () => this.end());
        });
        bindGameListener("Player Left", data => {
            if (this.session && data.newHost) lobby.hostName = data.newHost;
            this.left(data.player.name);
        });
        bindGameListener("Spectator Left", data => {
            if (this.session && data.newHost) lobby.hostName = data.newHost;
            this.left(data.spectator);
        });
        for (const event of ["New Player", "Spectator Change To Player"]) bindGameListener(event, data => {
            this.announce();
            if (data.name === selfName) {
                this.joiningAsPlayer = false;
                this.roomScope.after(CSL.syncDelay, () => this.sync());
            }
            if (!this.session) return;
            this.adapter.serverPlayers.set(data.name, cslClone(data));
            this.adapter.presentPlayers.set(data.name, cslClone(data));
            const player = this.session.players.find(player => player.name === data.name);
            if (player && quiz.players[player.id]) fireListener("Rejoining Player", { name: data.name, gamePlayerId: player.id });
            if (!player && this.session.isHost) lobby.changeToSpectator(data.name);
        });
        bindGameListener("Player Ready Change", change => {
            if (!this.session) return;
            for (const player of this.adapter.serverPlayers.values()) {
                if (player.gamePlayerId === change.gamePlayerId) player.ready = change.ready;
            }
        });
        bindGameListener("New Spectator", () => this.announce());
        bindGameListener("Player Changed To Spectator", data => {
            if (!this.session) return;
            const name = data.spectatorDescription.name;
            this.adapter.serverPlayers.delete(name);
            this.session.disconnect(name);
            const player = this.session.players.find(player => player.name === name);
            if (player && quiz.players[player.id]) {
                quiz.players[player.id].avatarDisabled = true;
                quiz.players[player.id].inGame = false;
            }
            if (name === selfName) {
                quiz.isSpectator = true;
                quiz.answerInput.active = false;
                quiz.answerInput.disable();
            }
        });
        bindGameListener("game closed", data => {
            const active = Boolean(this.session);
            this.dispose();
            if (!active) return;
            messageDisplayer.displayMessage("Room Closed", data.reason);
            lobby.leave({ supressServerMsg: true });
        });
        bindGameListener("Room Settings Changed", data => {
            if (!this.session) return;
            Object.assign(this.adapter.originalSettings, cslClone(data.changes));
            for (const player of this.adapter.serverPlayers.values()) player.ready = player.name === lobby.hostName;
        });
    }

    // Maintain answer-editor suggestions alongside AMQ's autocomplete updates
    bindAutocompleteListeners() {
        bindGameListener("get all song names", refreshCslAutocomplete, { afterClient: true });
        bindGameListener("update all song names", refreshCslAutocomplete, { afterClient: true });
    }

    // Redirect native controls only while a custom quiz owns the presentation
    installNativeControls() {
        const controller = this;
        quiz.cslControls = {
            updateAnswer: answer => controller.submitAnswer(answer),
            pause: paused => controller.session?.pause(paused)
        };
        const playerLeft = quiz._playerLeaveListner.fire;
        // Translate changed server IDs only for AMQ's own fixed quiz roster listener
        quiz._playerLeaveListner.fire = function (data) {
            if (!controller.session) return playerLeft.call(this, data);
            const player = controller.session.players.find(player => player.name === data.player.name);
            if (player && quiz.players[player.id]) return playerLeft.call(this, { ...data, player: { ...data.player, gamePlayerId: player.id } });
        };
        const submit = QuizTypeAnswerInputController.prototype.submitAnswer;
        // Redirect only custom-quiz submissions and preserve normal AMQ behavior
        QuizTypeAnswerInputController.prototype.submitAnswer = function (answer) {
            if (!controller.session) return submit.apply(this, arguments);
            controller.submitAnswer(answer, this.skipController);
        };
        const skip = quiz.skipController.sendSkipVote;
        // Send phase-specific votes without polling AMQ's private toggle state
        quiz.skipController.sendSkipVote = function () {
            if (!controller.session) return skip.apply(this, arguments);
            clearTimeout(this.autoVoteTimeout);
            controller.session.vote(this.toggled);
        };
        const videoReady = quiz.videoReady;
        // Associate native readiness with its exact session-and-round video ID
        quiz.videoReady = function (id) {
            if (!controller.session) return videoReady.apply(this, arguments);
            const round = controller.mediaRound(id);
            if (round) controller.session.ready(round, true);
        };
        const videoError = MoeVideoPlayer.prototype.handleError;
        // Exhaust alternate media before reporting a non-blocking load failure
        MoeVideoPlayer.prototype.handleError = function () {
            if (!controller.session) return videoError.apply(this, arguments);
            const round = controller.mediaRound(this.songId);
            if (!round) return;
            this.tryNextVideo();
            if (!Object.keys(this.videoMap).length) controller.session.ready(round, false);
        };
        const returnLobby = quiz.startReturnLobbyVote;
        // Keep normal lobby voting outside custom quizzes
        quiz.startReturnLobbyVote = function () {
            if (!controller.session) return returnLobby.apply(this, arguments);
            controller.stop();
        };
        const closeView = quiz.closeView;
        // Dispose only when the quiz actually closes, allowing canceled Leave dialogs
        quiz.closeView = function () {
            controller.dispose();
            return closeView.apply(this, arguments);
        };
        const closeLobby = lobby.closeView;
        // Clear passive discovery and queued chat when leaving the real room view
        lobby.closeView = function () {
            if (!controller.synthetic) controller.dispose();
            return closeLobby.apply(this, arguments);
        };
        // Capture custom pause clicks without removing native or third-party handlers
        quiz.pauseButton.$button[0].addEventListener("click", event => {
            if (!this.session) return;
            event.stopImmediatePropagation();
            event.preventDefault();
            this.session.pause();
        }, true);
    }

    // Give explicit submissions the normal skip behavior while keeping typing updates silent
    async submitAnswer(answer, skipController) {
        const session = this.session;
        if (!session) return;
        const round = session.current;
        try {
            const sent = await round.answers.submit(answer);
            if (!sent || this.session !== session || session.current !== round) return;
            if (skipController) skipController.highlight = true;
            fireListener("quiz answer", { answer, success: true });
            if (skipController && options.autoVoteSkipGuess) skipController.voteSkip();
        }
        catch (error) {
            sendSystemMessage(error.message);
        }
    }

    // Reject the most recently ended session only within its room and host
    isEndedSession(id, host = lobby.hostName) {
        const ended = this.lastEndedSession;
        return Boolean(ended && ended.id === id && ended.roomId === this.roomId && ended.host === host);
    }

    // Replace the single retired-session record without retiring temporary departures
    rememberEndedSession(id, host = lobby.hostName) {
        this.lastEndedSession = { id, host, roomId: this.roomId, time: cslNow(), q: (this.session?.sequence ?? 0) + 1, replied: -Infinity };
    }

    // Identify only a live session announced by the current room's current host
    sessionId() {
        if (this.roomId !== lobby.gameId || !cslSupportedRoom()) return "";
        if (this.session) {
            if (this.session.phase === "closed" || this.session.host !== lobby.hostName) return "";
            return this.session.id;
        }
        const discovery = this.discovery;
        if (!discovery || discovery.host !== lobby.hostName || this.isEndedSession(discovery.id)) return "";
        return cslNow() - discovery.time <= CSL.cacheTime ? discovery.id : "";
    }

    // Coalesce joins into one delayed announcement, only while hosting multiplayer CSL
    announce() {
        if (!this.session?.isHost || this.session.solo || this.announcementPending) return;
        this.announcementPending = true;
        this.roomScope.after(CSL.announcementDelay, () => {
            this.announcementPending = false;
            const session = this.session;
            if (!session?.isHost || session.solo || session.phase === "stopping") return;
            session.send(CSL_MESSAGE.ANNOUNCE, { q: session.applied, phase: session.phase }, session.round, 0, () => { }, "announcement");
        });
    }

    // Answer stragglers only in the room where this host recently ended the quiz
    canConfirmEnd(session) {
        return lobby.isHost && lobby.hostName === selfName && !lobby.soloMode && this.roomId === lobby.gameId && this.isEndedSession(session, selfName)
            && cslNow() - this.lastEndedSession.time < CSL.cacheTime;
    }

    // Permit public game traffic only for active CSL or its recovery handshake
    canSend({ session, type }) {
        if (type === CSL_MESSAGE.STOP && this.canConfirmEnd(session)) return true;
        const active = this.sessionId();
        if (!active || lobby.soloMode || session !== active) return false;
        return Boolean(this.session) || [CSL_MESSAGE.SYNC, CSL_MESSAGE.REPAIR].includes(type);
    }

    // Recheck room, mode, and session immediately before writing to public chat
    transmit(frame, envelope) {
        if (!this.canSend(envelope)) return false;
        socket.sendCommand({ type: "lobby", command: "game chat message", data: { msg: frame, teamMessage: false } });
        return true;
    }

    // Resolve round IDs only for the active session's own media
    mediaRound(id) {
        const prefix = `${this.session.id}:`;
        if (typeof id !== "string" || !id.startsWith(prefix)) return null;
        const round = Number(id.slice(prefix.length));
        return Number.isInteger(round) ? round : null;
    }

    // Limit parsing to current-room senders and allowed directions of authority
    allow({ session, sender, type }) {
        if (this.roomId !== lobby.gameId || !cslSupportedRoom()) return false;
        const roomSender = sender === selfName || sender === lobby.hostName
            || Object.values(lobby.players).some(player => player.name === sender)
            || this.session?.players.some(player => player.name === sender)
            || gameChat.spectators.some(player => player.name === sender);
        if (!roomSender) return false;
        if ((type === CSL_MESSAGE.SYNC || type === CSL_MESSAGE.PING) && this.canConfirmEnd(session)) return true;
        if (type === CSL_MESSAGE.SYNC) return this.session?.isHost && session === this.session.id;
        if (!this.session && lobby.inLobby && sender === lobby.hostName && !this.isEndedSession(session)) {
            if (type === CSL_MESSAGE.ANNOUNCE || type === CSL_MESSAGE.PREPARE
                || (CSL_PROTOCOL[type]?.sequenced && type !== CSL_MESSAGE.STOP)) return true;
        }
        if (type === CSL_MESSAGE.SNAPSHOT) return session === this.sessionId() && sender === lobby.hostName && Boolean(this.syncNonce);
        if (type === CSL_MESSAGE.BEGIN) return !this.session && lobby.inLobby && sender === lobby.hostName && !this.isEndedSession(session);
        if (!this.session && [CSL_MESSAGE.REPAIR, CSL_MESSAGE.STOP].includes(type)) return session === this.sessionId() && sender === lobby.hostName;
        if (session !== this.session?.id) return false;
        const definition = CSL_PROTOCOL[type];
        return Boolean(definition && (!definition.host || sender === this.session.host));
    }

    // Handle lobby prompts and transport frames independently of rendering
    chat(message) {
        const lobbyCommand = cslLobbyCommand(message.message);
        if (lobbyCommand) {
            if (!this.lobbyCommandsAllowed() || message.sender !== lobby.hostName || this.lobbyCommandIds.has(message.messageId)) return;
            this.lobbyCommandIds.add(message.messageId);
            if (this.lobbyCommandIds.size > 64) this.lobbyCommandIds.delete(this.lobbyCommandIds.values().next().value);
            socket.sendCommand({ type: "lobby", command: "game chat message", data: { msg: lobbyCommand.reply(), teamMessage: false } });
        }
        else {
            if (typeof message.message !== "string") return;
            if (!message.message.startsWith(CSL.prefix)) return;
            this.transport.receive(message.message, message.sender);
        }
    }

    // Construct session hooks with all AMQ-specific effects kept in the adapter
    hooks() {
        return {
            start: session => this.adapter.start(session),
            prepare: (session, round, media) => this.adapter.prepare(session, round, media),
            buffer: session => this.adapter.buffer(session),
            play: session => this.adapter.play(session),
            lock: session => this.adapter.lock(session),
            extra: () => fireListener("extra guess time"),
            result: (session, result) => this.adapter.result(session, result),
            restore: session => this.adapter.restore(session),
            finish: (session, ranks) => this.adapter.finish(session, ranks),
            pause: session => fireListener(session.paused ? "quiz pause triggered" : "quiz unpause triggered", { playerName: session.host }),
            answered: (session, id, time) => fireListener("player answered", [{ answerTime: time, gamePlayerIds: [id] }]),
            sync: () => this.sync(),
            warning: sendSystemMessage,
            end: () => this.end()
        };
    }

    // Select in-memory delivery for solo while preserving identical session rules
    emit(session, round, type, value, priority, done, replaceKey) {
        if (this.adapter.originalSolo) {
            this.session.receive({ session, round, type, sender: selfName }, cslClone(value));
            done();
            return;
        }
        this.transport.send(session, round, type, value, priority, done, replaceKey);
    }

    // Discard a session when its local AMQ presentation fails to start
    startSession(session, announce = false) {
        this.session = session;
        try {
            session.start(announce);
            return true;
        }
        catch (error) {
            this.dispose();
            if (announce) throw error;
            sendSystemMessage(`Unable to open the custom quiz: ${error.message}`);
            return false;
        }
    }

    // Start a fixed host plan without sharing the editable song array
    start(config, plan) {
        if (this.session) throw new Error("A custom quiz is already running");
        if (!cslSupportedRoom() || !lobby.inLobby || !lobby.isHost) throw new Error("Use a normal solo or multiplayer lobby as host");
        if (!cslValidConfig(config)) throw new Error("Invalid quiz settings");
        this.adapter.capture();
        const roster = [...this.adapter.serverPlayers.values()].map(player => ({ id: player.gamePlayerId, name: player.name }));
        if (roster.length > CSL.maxPlayers) throw new Error(`CSL supports at most ${CSL.maxPlayers} players`);
        if (!this.validRoster(roster)) throw new Error("Invalid player roster");
        this.startSession(new CslSession({
            id: cslSessionId(), name: selfName, host: selfName, config, roster, plan, solo: this.adapter.originalSolo,
            volumeLookup: new CslVolumeLookup(this.volumeCache), emit: (...args) => this.emit(...args), hooks: this.hooks()
        }), true);
    }

    // Validate lobby announcements and nonce-bound recovery before creating a session
    receive(envelope, value) {
        if (!this.allow(envelope)) return;
        if (!value || typeof value !== "object") return;
        const { type, sender, session, round } = envelope;
        if ((type === CSL_MESSAGE.SYNC || type === CSL_MESSAGE.PING) && this.canConfirmEnd(session)) {
            const ended = this.lastEndedSession;
            if (cslNow() - ended.replied >= 1000) {
                ended.replied = cslNow();
                this.transport.send(session, 0, CSL_MESSAGE.STOP, { q: ended.q }, 0);
            }
            return;
        }
        if (type === CSL_MESSAGE.ANNOUNCE && !this.validDiscovery(envelope, value)) return;
        if (!this.session && this.validDiscovery(envelope, value)) {
            if (this.discovery?.id !== session || this.discovery.host !== sender) {
                this.transport.reset();
                this.syncNonce = "";
                this.lastSyncSent = -Infinity;
            }
            this.discovery = { id: session, host: sender, time: cslNow() };
            this.sync();
            return;
        }
        if (type === CSL_MESSAGE.STOP && !this.session) {
            if (Number.isSafeInteger(value.q) && value.q >= 0) {
                this.rememberEndedSession(session, sender);
                this.dispose();
            }
            return;
        }
        if (type === CSL_MESSAGE.SYNC) {
            if (this.session?.isHost && /^[a-f0-9]{12}$/.test(value.nonce) && cslNow() - (this.syncRequests.get(sender) ?? -Infinity) >= 4000) {
                this.syncRequests.set(sender, cslNow());
                this.session.sync.snapshot(sender, value.nonce, this.adapter.serverPlayers.has(sender));
            }
            return;
        }
        if (type === CSL_MESSAGE.BEGIN) {
            if (!cslValidConfig(value.config) || !this.validRoster(value.roster)) return;
            const allPlayersPresent = value.roster.every(player => {
                return Object.values(lobby.players).some(local => local.name === player.name);
            });
            if (!allPlayersPresent) return;
            this.adapter.capture();
            this.discovery = null;
            this.syncNonce = "";
            this.transport.cancel(session);
            this.startSession(new CslSession({
                id: session, name: selfName, host: sender, config: value.config, roster: value.roster,
                emit: (...args) => this.emit(...args), hooks: this.hooks()
            }));
            return;
        }
        if (type === CSL_MESSAGE.SNAPSHOT) {
            if (this.validSnapshot(value, round)) this.restoreSnapshot(envelope, value);
            return;
        }
        this.session?.receive(envelope, value);
    }

    // Reject ambiguous participant identities before they enter a session
    validRoster(roster) {
        if (!Array.isArray(roster) || roster.length === 0 || roster.length > CSL.maxPlayers) return false;
        if (new Set(roster.map(player => player.id)).size !== roster.length) return false;
        if (new Set(roster.map(player => player.name)).size !== roster.length) return false;
        return roster.every(player => {
            if (!Number.isSafeInteger(player.id) || player.id < 0) return false;
            return typeof player.name === "string" && player.name.length > 0 && player.name.length <= 64;
        });
    }

    // Validate recovery state completely before changing lobby roles or quiz state
    validSnapshot(value, round) {
        if (value.to !== selfName || value.nonce !== this.syncNonce) return false;
        if (!cslValidConfig(value.config) || !this.validRoster(value.players)) return false;
        if (!Number.isSafeInteger(value.q) || value.q < 0) return false;
        if (!Number.isInteger(round) || round < 0 || round > value.config.totalSongs) return false;
        if (!Array.isArray(value.media) || value.media.length > 2) return false;
        if (!value.media.every(entry => Array.isArray(entry) && Number.isInteger(entry[0]) && cslValidMedia(entry[1]))) return false;
        if (!cslValidPlayerState(value.players, value.config) || typeof value.paused !== "boolean") return false;
        if (!["starting", "buffering", "guessing", "locking", "collecting", "revealing", "finished"].includes(value.phase)) return false;
        if ((value.phase === "revealing") !== (value.result !== undefined)) return false;
        if ((value.phase === "finished") !== (value.ranks !== null)) return false;
        if (value.phase === "collecting" && !cslValidControl(CSL_MESSAGE.COLLECT, value, value.players, value.config)) return false;
        if (value.result !== undefined) {
            const result = { ...value.result, players: value.players };
            if (!cslValidControl(CSL_MESSAGE.RESULT, result, value.players, value.config)) return false;
        }
        if (this.session && (value.players.length !== this.session.players.length || value.players.some((player, index) => {
            const current = this.session.players[index];
            return current.id !== player.id || current.name !== player.name;
        }))) return false;
        return true;
    }

    // Resume a validated snapshot, restoring a returning player's lobby role first
    restoreSnapshot({ session, sender, round }, value) {
        if (this.session && this.session.id !== session) return;
        if (this.session && (value.q < this.session.applied || round < this.session.round)) return;
        if (!this.session && lobby.isSpectator && value.players.some(player => player.name === selfName)) {
            this.syncNonce = "";
            if (!this.joiningAsPlayer) {
                this.joiningAsPlayer = true;
                socket.sendCommand({ type: "lobby", command: "change to player" });
            }
            return;
        }
        if (!this.session) {
            this.adapter.capture();
            const restoredSession = new CslSession({
                id: session, name: selfName, host: sender, config: value.config, roster: value.players,
                emit: (...args) => this.emit(...args), hooks: this.hooks()
            });
            if (!this.startSession(restoredSession)) return;
        }
        this.syncNonce = "";
        this.discovery = null;
        this.session.sync.restore(value, round);
    }

    // Recognize host gameplay packets before requesting a fully validated snapshot
    validDiscovery({ type, round }, value) {
        if (!Number.isInteger(round) || round < 0 || round > CSL.maxRound) return false;
        if (type === CSL_MESSAGE.PREPARE) return round > 0 && cslValidMedia(value);
        if (!Number.isSafeInteger(value.q) || value.q < 0) return false;
        if (type === CSL_MESSAGE.ANNOUNCE) return ["starting", "buffering", "guessing", "locking", "collecting", "revealing", "finished"].includes(value.phase);
        if (round === 0 || value.q === 0) return false;
        if ([CSL_MESSAGE.PLAY, CSL_MESSAGE.LOCK].includes(type)) return true;
        if (type === CSL_MESSAGE.COLLECT) return Array.isArray(value.commits) && value.commits.length <= CSL.maxPlayers;
        if (type === CSL_MESSAGE.RESULT) return typeof value.finished === "boolean" && cslValidSong(value.song, false);
        if (type === CSL_MESSAGE.FINAL) {
            return Array.isArray(value.places) && value.places.length > 0 && value.places.length <= CSL.maxPlayers
                && value.places.every(place => Number.isInteger(place) && place > 0 && place <= value.places.length);
        }
        if (type === CSL_MESSAGE.PAUSE) return typeof value.paused === "boolean";
        return type === CSL_MESSAGE.CONNECTION && Number.isInteger(value.index) && value.index >= 0
            && value.index < CSL.maxPlayers && typeof value.connected === "boolean";
    }

    // Request fresh state with a nonce that cannot be satisfied by chat history
    sync() {
        let attempt = 0;
        const session = this.sessionId();
        if (!session || this.session?.isHost || lobby.soloMode || this.syncNonce || cslNow() - this.lastSyncSent < 4000) return;
        const nonce = this.syncNonce = cslRandom();
        this.lastSnapshotFragment = -Infinity;
        const applied = this.session?.applied;
        const request = () => {
            if (this.syncNonce !== nonce || this.sessionId() !== session) return;
            if (this.session && this.session.applied > applied && !this.session.sync.pending.size) {
                this.syncNonce = "";
                return;
            }
            if (cslNow() - this.lastSnapshotFragment < CSL.watchdogGrace) {
                this.roomScope.after(CSL.syncDelay, request);
                return;
            }
            if (attempt++ >= 3) {
                this.syncNonce = "";
                if (this.session) {
                    sendSystemMessage("The CSL host stopped responding. Returning to the lobby.");
                    this.end();
                }
                return;
            }
            this.lastSyncSent = cslNow();
            this.transport.send(session, 0, CSL_MESSAGE.SYNC, { nonce }, 1, () => {}, "sync");
            this.roomScope.after(CSL.syncDelay, request);
        };
        request();
    }

    // Use AMQ's current lobby state for manual prompts, independently of CSL tracking
    lobbyCommandsAllowed() {
        return lobby.inLobby && ["Solo", "Multiplayer"].includes(lobby.settings.gameMode);
    }

    // Broadcast one host request; the host replies through the same chat listener
    promptLobby(entry) {
        if (!Object.values(CSL_LOBBY_COMMAND).includes(entry)) return;
        if (!this.lobbyCommandsAllowed() || !lobby.isHost) return sendSystemMessage("Use these buttons as host in a normal solo or multiplayer lobby");
        socket.sendCommand({ type: "lobby", command: "game chat message", data: { msg: entry.command, teamMessage: false } });
    }

    // Track actual departures separately from custom quiz score/player identities
    left(name) {
        if (!this.session) return;
        this.syncRequests.delete(name);
        this.transport.forgetPeer(this.session.id, name);
        this.adapter.serverPlayers.delete(name);
        if (name === this.session.host) {
            sendSystemMessage("Host left; ending custom quiz");
            this.roomScope.after(0, () => this.end());
        }
        else this.session.disconnect(name);
    }

    // Route the existing stop hotkey and lobby control through host authority
    stop() {
        if (this.session?.phase === "stopping") return;
        if (this.session?.isHost) this.transport.cancel(this.session.id);
        this.session?.stop();
    }

    // Retire a completed or aborted session before returning to the real lobby
    end() {
        if (!this.session) return;
        this.rememberEndedSession(this.session.id, this.session.host);
        this.dispose();
        this.adapter.end();
    }

    // Release local state while allowing rejoining a session that is still running
    dispose() {
        this.roomScope.close();
        this.roomScope = new CslScope();
        this.transport.reset();
        this.discovery = null;
        this.syncNonce = "";
        this.lastSyncSent = -Infinity;
        this.joiningAsPlayer = false;
        this.announcementPending = false;
        this.syncRequests.clear();
        this.lobbyCommandIds.clear();
        if (!this.session) return;
        this.session.close();
        this.session = null;
        quiz.cslActive = false;
    }
}

startScript();
