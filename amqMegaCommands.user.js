// ==UserScript==
// @name         AMQ Mega Commands
// @namespace    https://github.com/kempanator
// @version      0.189
// @description  Commands for AMQ Chat
// @author       kempanator
// @match        https://*.animemusicquiz.com/*
// @grant        unsafeWindow
// @grant        GM_xmlhttpRequest
// @connect      catbox.video
// @connect      myanimelist.net
// @connect      animemusicquiz.com
// @require      https://github.com/joske2865/AMQ-Scripts/raw/master/common/amqScriptInfo.js
// @downloadURL  https://github.com/kempanator/amq-scripts/raw/main/amqMegaCommands.user.js
// @updateURL    https://github.com/kempanator/amq-scripts/raw/main/amqMegaCommands.user.js
// ==/UserScript==

/*
IMPORTANT: disable these scripts before installing
- dice roller by thejoseph98/joske2865
- chat commands by nyamu
- auto ready by nyamu
- auto answer on keypress by (unknown)
- command invite by minigamer42
- no dropdown by juvian
- no sample reset by miyuki
- may the sample go on by einlar

GAME SETTINGS
/size [2-100]             change room size
/type [oei]               change song types
/random                   change selection type to random
/unwatched                change selection type to unwatched
/watched                  change selection type to watched
/time [1-60]              change song guess time
/extratime [0-15]         change song guess extra time
/sample [low] [high]      change start sample point
/lives [1-5]              change number of lives
/team [1-8]               change team size
/songs [5-100]            change number of songs
/dif [low] [high]         change difficulty
/vintage [text]           change vintage
/genre [text]             change genre
/tag [text]               change tags
/loot [size] [time]       change to looting mode with inventory size and looting time
/boss [lives] [powerups] [maxsongs]  change to boss mode
/hint                     change to hint mode
/year [low] [high]        change year filter
/season [text]            change season filter (winter, spring, summer, fall)
/ds                       reset to default settings

IN GAME/LOBBY
/autoskip                 automatically vote skip at the beginning of each song
/autoskip [seconds]       automatically vote skip after # of seconds
/autoskip valid           automatically vote skip after first valid team answer
/autokey                  automatically submit answer on each key press
/autothrow [text]         automatically send answer at the beginning of each song
/autocopy [name]          automatically copy a team member's answer
/automute [seconds]       automatically mute sound during quiz after # of seconds
/autounmute [seconds]     automatically unmute sound during quiz after # of seconds
/automutetoggle [list]    start unmuted and automatically toggle mute iterating over a list of # of seconds
/automuterandom [time]    automatically mute a random time interval during guess phase
/autounmuterandom [time]  automatically unmute a random time interval during guess phase
/autohint [type]          automatically request a hint in hint mode
/autoready                automatically ready up in lobby
/autostart                automatically start the game when everyone is ready if you are host
/autopause                automatically pause the quiz when a player leaves or disconnects if you are host
/autohost [name]          automatically promote player to host if you are the current host
/autoinvite [name]        automatically invite a player to your room when they log in (only friends)
/autoaccept [option]      automatically accept game invites (options: friends, all)
/autolobby                automatically vote return to lobby when host starts a vote
/autojoin [id] [password] automatically join a room by ID
/autodownloadsong [text]  automatically download songs (options: mp3, video)
/autodownloadjson [text]  automatically download quiz JSON files (options: solo, ranked, tour)
/ready                    ready/unready in lobby
/invite [name]            invite player to game
/host [name]              promote player to host
/kick [name]              kick player
/skip                     vote skip on current song
/pause                    pause/unpause game
/lobby                    start return to lobby vote
/leave                    leave room
/rejoin [seconds]         leave and rejoin the room you're in after # of seconds
/spec                     change to spectator
/join                     change from spectator to player in lobby
/queue                    join/leave queue
/volume [0-100]           change volume
/quality [text]           change video quality to mp3, 480, 720
/countdown [seconds]      start game after # of seconds
/dropdown                 enable/disable anime dropdowns
/dropdownspec             enable dropdown while spectating
/video speed [number]     change client-side song playback speed (0.0625 - 16)
/mutereplay               auto mute during the replay phase
/mutesubmit               auto mute after answer submit
/continuesample           continue sample after answer reveal instead of resetting
/loopvideo                loop the video when it ends
/reverse                  reverse audio playback
/pitch [multiplier]       pitch shift audio (disable with no value)
/alien [number]           set # of aliens for alien gamemode

OTHER
/roll                     roll number, player, teammate, playerteam, spectator
/shuffle [list]           shuffle a list of anything (separate with commas)
/startvote [list]         start a vote with a list of options (separate with commas)
/stopvote                 stop the vote and print results
/calc [expression]        calculate a math expression
/list [a|m|k|o] [name]    change anime list
/list off                 clear anime list
/rules                    show list of gamemodes and rules
/info                     show list of external utilities
/clear                    clear chat
/dm [name] [text]         direct message a player
/profile [name]           show profile window of any player
/password                 reveal private room password
/invisible                show invisible friends
/background [url]         change the background
/logout                   log out
/relog                    log out, log in, and auto join the room you were in
/alerts [type]            toggle alerts
/noafkkick                prevent disconnects and host removal for being idle
/animatedavatars [on|off] toggle avatar animations or show static poses
/version                  check the version of this script
/commands [on|off]        turn this script on or off
*/

"use strict";
// Handle automatic login separately from game initialization
if (document.querySelector("#loginPage")) {
    confirmRelogLogin();
    return;
}
if (typeof Listener === "undefined") return;

// === Settings and runtime state ===

const MAX_COMMAND_DELAY = 2147483647; // 2^31 - 1, larger values can overflow

let storedSettingSchema;
let lastCommandStorageError = null;
let saveData;
let autoAcceptInvite;
let autoCopy;
let autoDownloadSong;
let autoDownloadJson;
let autoHint;
let autoHost;
let autoInvite;
let autoJoinRoom;
let autoKey;
let autoMute;
let autoPause;
let autoReady;
let autoShareAnswer;
let autoStart;
let autoStartCheckTimer = null;
let autoStartGeneration = 0;
let rejoinOperation = null;
let rejoinActionDepth = 0;
let rankedDivisionId;
let autoStatus;
let autoSwitch;
let autoThrow;
let autoVoteLobby;
let autoVoteSkip;
let backgroundURL;
let commandPrefix;
let commandPickerEnabled;
let commands;
let continueSample;
let coopPaste;
let coopPrefix = "[CP] ";
let countdown = null;
let countdownInterval;
let dropdown;
let dropdownInSpec;
let enableAllProfileButtons;
let hidePlayers;
let lastUsedVersion;
let loopVideo;
let malClientId;
let muteReplay;
let muteSubmit;
let noAfkKick;
let noAfkKickUnavailable = false;
let releaseNoAfkKickHooks;
let animatedAvatars;
const avatarApps = new Set();
let originalSpineUpdate;
let originalSpineRender;
let playerDetection;
let printLoot;
let reorder;
let selfDM;
let videoBlur;
let videoCrop;
let videoScale;
let videoSpeed;
let voteOptions = Object.create(null);
let votes = Object.create(null);
const voteLabels = new Map();
let voteChannel = null;
let audioBuffers = {}; //{songNumber: {startPoint, audioBuffer}, ...}
let audioContext = new window.AudioContext();
let acPlaybackRate = null;
let acReverse = false;
let sourceNode = null;
let songAutomation = null;
const songTimers = new Map();
let commandRoomGeneration = 0;
const commandMuteReasons = new Map();
let commandAudioReady = false;
let commandAudioGain = null;
let commandAudioPlayback = null;
let commandAudioResumeToken = null;
const commandAudioRequests = new Map();
let committedCommandSettings = null;
let lastSavedCommandSettings = null;
let selfColor;
let friendColor;
let blockedColor;
let customColors;
let customColorGroupIndex = new Map();
let alerts;
let commandPersist;
let hotkeyController;
let incomingDMRegistry;
let incomingDMRouter;
let forceAllRegistry;
let forceAllRouter;
let activeCommandViews;
let reorderEditors;
let reorderDrag;
let reorderRefreshTimer;
let reorderRefreshPending;

// Hotkey actions, defaults, and execution order
const hotkeyActions = {
    autoKey: {
        label: "Toggle Auto Key",
        run: () => executeHotkeyCommand("ak")
    },
    dropdown: {
        label: "Toggle Dropdown",
        run: () => executeHotkeyCommand("dropdown")
    },
    mute: {
        label: "Toggle Mute",
        run: () => {
            const operation = getEffectiveMuteState().muted ? "unmute" : "mute";
            return executeHotkeyCommand("volume", [operation]);
        }
    },
    ready: {
        label: "Ready",
        run: () => executeHotkeyCommand("ready")
    },
    joinSpectate: {
        label: "Join / Spectate",
        run: () => {
            const isSpectator = lobby.inLobby ? lobby.isSpectator : quiz.isSpectator;
            return executeHotkeyCommand(isSpectator ? "join" : "spectate");
        }
    },
    start: {
        label: "Start Quiz",
        run: () => executeHotkeyCommand("start")
    },
    leave: {
        label: "Leave Quiz",
        run: () => executeHotkeyCommand("leave")
    },
    rejoin: {
        label: "Rejoin Quiz",
        run: () => executeHotkeyCommand("rejoin")
    },
    lobby: {
        label: "Return to Lobby",
        run: () => executeHotkeyCommand("lobby")
    },
    pause: {
        label: "Pause / Unpause",
        run: () => executeHotkeyCommand("pause")
    },
    voteSkip: {
        label: "Vote Skip",
        run: () => executeHotkeyCommand("skip")
    },
    relog: {
        label: "Relog",
        run: () => executeHotkeyCommand("relog")
    },
    mcHelpWindow: {
        label: "Open Commands",
        run: () => {
            $("#mcSettingsModal").modal("toggle");
        }
    },
    songHistoryWindow: {
        label: "Open Song History",
        run: () => {
            songHistoryWindow.trigger();
        }
    },
    settingsWindow: {
        label: "Open Settings",
        run: () => {
            options.$modal.modal("toggle");
        }
    },
    focusDropdown: {
        label: "Focus Dropdown",
        run: () => {
            if (quiz.inQuiz) $("#qpAnswerInput").focus();
        }
    },
    focusChat: {
        label: "Focus Chat",
        run: () => {
            if ($("#gcInput").is(":visible")) $("#gcInput").focus();
            else if ($("#nexusCoopChatInput").is(":visible")) $("#nexusCoopChatInput").focus();
        }
    }
};

const commandSettings = {
    autoAcceptInvite: { get: () => autoAcceptInvite },
    autoCopy: { get: () => autoCopy },
    autoDownloadSong: { get: () => autoDownloadSong, summary: () => autoDownloadSong.length ? `Auto Download Song: ${autoDownloadSong.join(", ")}` : undefined },
    autoDownloadJson: { get: () => autoDownloadJson, summary: () => autoDownloadJson.length ? `Auto Download JSON: ${autoDownloadJson.join(", ")}` : undefined },
    autoHint: { get: () => autoHint, summary: () => autoHint ? `Auto Hint: ${hintNames[autoHint]}` : undefined },
    autoHost: { get: () => autoHost },
    autoInvite: { get: () => autoInvite, summary: () => autoInvite ? `Auto Invite: ${autoInvite}` : undefined },
    autoKey: { get: () => autoKey },
    autoMute: { get: () => autoMute },
    autoPause: { get: () => autoPause },
    autoReady: { get: () => autoReady },
    autoShareAnswer: { get: () => autoShareAnswer },
    autoStart: { get: () => autoStart, serialize: () => ({ delay: autoStart.delay, remaining: autoStart.remaining }) },
    autoStatus: { get: () => autoStatus },
    autoSwitch: { get: () => autoSwitch, summary: () => autoSwitch.mode ? `Auto Switch: ${autoSwitch.mode}` : undefined },
    autoThrow: { get: () => autoThrow },
    autoVoteLobby: { get: () => autoVoteLobby },
    autoVoteSkip: { get: () => autoVoteSkip },
    continueSample: { get: () => continueSample },
    coopPaste: { get: () => coopPaste, summary: () => coopPaste ? "Co-op Auto Paste: Enabled" : undefined },
    dropdown: { get: () => dropdown },
    dropdownInSpec: { get: () => dropdownInSpec },
    loopVideo: { get: () => loopVideo },
    muteReplay: { get: () => muteReplay },
    muteSubmit: { get: () => muteSubmit },
    noAfkKick: { get: () => noAfkKick },
    animatedAvatars: { get: () => animatedAvatars },
    videoBlur: { get: () => videoBlur },
    videoCrop: { get: () => videoCrop },
    videoScale: { get: () => videoScale },
    videoSpeed: { get: () => videoSpeed, summary: () => videoSpeed.length ? `Song Playback Speed: ${videoSpeed.join("–")}x` : undefined },
    autoJoinRoom: { get: () => autoJoinRoom, summary: () => autoJoinRoom ? `Auto Join Room: ${autoJoinRoom.id || autoJoinRoom.type}` : undefined },
    acReverse: { get: () => acReverse },
    acPlaybackRate: { get: () => acPlaybackRate },
};

// === Command reference data ===

const rules = {
    "alien": "https://pastebin.com/LxLMg1nA",
    "blackjack": "https://pastebin.com/kcq7hsJm",
    "dualraidboss": "https://pastebin.com/XkG7WWwj",
    "hotpotato": "https://pastebin.com/qdr4g6Jp",
    "newgamemode": "https://pastebin.com/TAyYVsii",
    "password": "https://pastebin.com/17vKE78J",
    "pgm": "https://pastebin.com/CEc0uSHp",
    "pictionary": "https://pastebin.com/qc3NQJdX",
    "raidboss": "https://pastebin.com/NE28GUPq",
    "reversepassword": "https://pastebin.com/S8cQahNA",
    "spy": "https://pastebin.com/Q1Z35czX",
    "warlords": "https://pastebin.com/zWNRFsC3",
};
const scripts = {
    "highlightfriends": "https://github.com/nyamu-amq/amq_scripts/raw/master/amqHighlightFriends.user.js",
    "notificationsounds": "https://github.com/kempanator/amq-scripts/raw/main/amqNotificationSounds.user.js",
    "songlistui": "https://github.com/joske2865/AMQ-Scripts/raw/master/amqSongListUI.user.js",
    "answertime": "https://github.com/amq-script-project/AMQ-Scripts/raw/master/gameplay/amqPlayerAnswerTimeDisplay.user.js",
    "speedrun": "https://github.com/joske2865/AMQ-Scripts/raw/master/amqSpeedrun.user.js",
    "emojianswer": "https://github.com/nyamu-amq/amq_scripts/raw/master/amqEmojiAnswer.user.js",
    "answerstats": "https://github.com/kempanator/amq-scripts/raw/main/amqAnswerStats.user.js",
    "chatplus": "https://github.com/kempanator/amq-scripts/raw/main/amqChatPlus.user.js",
    "customsonglistgame": "https://github.com/kempanator/amq-scripts/raw/main/amqCustomSongListGame.user.js",
    "megacommands": "https://github.com/kempanator/amq-scripts/raw/main/amqMegaCommands.user.js",
    "newgamemodeui": "https://github.com/kempanator/amq-scripts/raw/main/amqNewGameModeUI.user.js",
    "quickloadlists": "https://github.com/kempanator/amq-scripts/raw/main/amqQuickLoadLists.user.js",
    "showroomplayers": "https://github.com/kempanator/amq-scripts/raw/main/amqShowRoomPlayers.user.js",
    "spy": "https://github.com/ayyu/amq-userscripts/raw/master/userscripts/amqHostSpyMode.user.js",
    "elodiestyle": "https://userstyles.world/style/1435",
};
const info = {
    "draw": "https://magma.com",
    "piano": "https://musiclab.chromeexperiments.com/Shared-Piano/#amqpiano",
    "turnofflist": "https://files.catbox.moe/hn1mhw.png",
};
const dqMap = {
    "Naruto": { genre: [1, 2, 3, 4, 6, 17], years: [2002, 2002], seasons: [3, 3] },
    "Neon Genesis Evangelion": { genre: [1, 4, 9, 11, 12, 14], years: [1995, 1995], seasons: [3, 3] },
    "Gintama": { genre: [1, 3, 4, 14], tags: [39], years: [2006, 2006], seasons: [1, 1] },
    "Detective Conan": { genre: [2, 3, 11, 12], years: [1996, 1996], seasons: [0, 0] },
    "BECK: Mongolian Chop Squad": { genre: [3, 4, 10, 15], years: [2004, 2004], seasons: [3, 3] },
    "Initial D": { genre: [1, 4, 16], years: [1998, 1998], seasons: [1, 1] },
    "Urusei Yatsura": { genre: [3, 4, 13, 14, 15], years: [1981, 1981], seasons: [3, 3] },
    "Touch": { genre: [4, 13, 15, 16], years: [1985, 1985], seasons: [0, 0] },
    "Code Geass: Lelouch of the Rebellion Remake Movies": { genre: [1, 4, 9, 14, 18], years: [2017, 2018], seasons: [3, 1] },
    "High School of the Dead": { genre: [1, 4, 5, 7, 13, 17], years: [2010, 2010], seasons: [2, 2] },
    "Senki Zesshou Symphogear GX": { genre: [1, 4, 8, 10, 14], years: [2015, 2015], seasons: [2, 2] },
    "Ojamajo Doremi Dokkaan!": { genre: [3, 4, 6, 8, 15], years: [2002, 2002], seasons: [0, 0] },
    "Macross Delta": { genre: [1, 9, 10, 13, 14], years: [2016, 2016], seasons: [1, 1] },
    "Macross 7": { genre: [1, 3, 4, 9, 10, 14], years: [1994, 1994], seasons: [3, 3] },
    "Mobile Suit Gundam Seed Destiny": { genre: [1, 4, 9, 13, 14], years: [2004, 2004], seasons: [3, 3] },
    "Zombie Land Saga Revenge": { genre: [3, 10, 17], years: [2021, 2021], seasons: [1, 1] },
    "Revue Starlight": { genre: [1, 4, 10, 12], years: [2018, 2018], seasons: [2, 2] },
    "Idoly Pride": { genre: [4, 10, 15, 17], years: [2021, 2021], seasons: [0, 0] },
    "Extra Olympia Kyklos": { genre: [3, 6, 15, 16], years: [2020, 2020], seasons: [1, 1] },
    "Japan Animator Expo": { genre: [1, 5, 6, 9, 10, 17], years: [2014, 2014], seasons: [3, 3] },
    "Persona 4 the Animation": { genre: [1, 2, 11, 14, 17], years: [2011, 2011], seasons: [3, 3] },
    "Ranma 1/2": { genre: [1, 3, 5, 13, 15], years: [1989, 1989], seasons: [1, 1] },
    "Re:Zero: Starting Life in Another World": { genre: [1, 2, 4, 6, 12, 13, 18], years: [2016, 2021], seasons: [1, 0] },
    "NieR:Automata Ver1.1a": { genre: [1, 4, 6, 12, 14], years: [2023, 2023], seasons: [0, 0] },
    "Guilty Crown": { genre: [1, 4, 9, 12, 13, 14], years: [2011, 2011], seasons: [3, 3] },
    ".hack//Sign": { genre: [2, 6, 11, 14], years: [2002, 2002], seasons: [1, 1] },
    "Heaven's Lost Property": { genre: [3, 5, 13, 14, 15, 17], years: [2009, 2009], seasons: [3, 3] },
    "White Album 2": { genre: [4, 10, 13, 15], years: [2013, 2013], seasons: [3, 3] },
    "Kimagure Orange★Road": { genre: [1, 3, 4, 6, 13], years: [1987, 1987], seasons: [1, 1] },
    "Cardcaptor Sakura": { genre: [3, 4, 6, 8, 13], years: [1998, 1998], seasons: [1, 1] },
    "Healer Girl": { genre: [10, 15, 17], years: [2022, 2022], seasons: [1, 1] },
    "Puella Magi Madoka Magica": { genre: [1, 4, 6, 8, 12, 18], years: [2011, 2011], seasons: [0, 0] },
    "Magic Knight Rayearth": { genre: [2, 4, 6, 8, 9], years: [1994, 1995], seasons: [3, 1] },
    "Fate/kaleid liner Prisma☆Illya 2wei Herz!": { genre: [1, 3, 5, 6, 8], years: [2015, 2015], seasons: [2, 2] },
    "Aquarion Evol": { genre: [1, 4, 6, 9, 13, 14], years: [2012, 2012], seasons: [0, 0] },
    "Wolf's Rain": { genre: [1, 2, 4, 6, 11, 14], years: [2003, 2003], seasons: [0, 0] },
    "Koyomimonogatari": { genre: [3, 11, 17], years: [2016, 2016], seasons: [0, 0] },
    "Beastars": { genre: [4, 11, 12, 13, 15], years: [2019, 2021], seasons: [3, 0] },
    "Vivy: Fluorite Eye's Song": { genre: [1, 4, 10, 14, 18], years: [2021, 2021], seasons: [1, 1] },
    "Monogatari Series Second Season": { genre: [3, 4, 11, 12, 13, 17], years: [2013, 2013], seasons: [2, 2] },
    "Hikaru no Go": { genre: [3, 16, 17], years: [2001, 2001], seasons: [3, 3] },
    "Dorohedoro": { genre: [1, 2, 3, 6, 7, 11], years: [2020, 2020], seasons: [0, 0] },
    "Negima!?": { genre: [2, 3, 5, 6, 13], years: [2006, 2006], seasons: [3, 3] },
    "Akame ga Kill!": { genre: [1, 2, 4, 6, 7, 12, 18], years: [2014, 2014], seasons: [2, 2] },
    "Magical Girl Site": { genre: [1, 4, 7, 8, 12, 17], years: [2018, 2018], seasons: [1, 1] },
    "Made in Abyss": { genre: [2, 4, 6, 7, 11, 14], years: [2017, 2017], seasons: [2, 2] },
    "Girls' Last Tour": { genre: [2, 14, 15], years: [2017, 2017], seasons: [3, 3] },
    "Mirai Nikki": { genre: [1, 7, 11, 12, 17, 18], years: [2011, 2011], seasons: [3, 3] },
    "MF Ghost 3rd Season": { genre: [16], tags: [10], years: [2026, 2026], seasons: [0, 0] },
};
const dqTypeMap = {
    "OP": "Detective Conan",
    "ED": "Detective Conan",
    "IN": "Initial D",
};
const socialStatusMap = {
    1: "online",
    2: "do not disturb",
    3: "away",
    4: "invisible",
};

// Active controls own state changes, status messages, and follow-up actions
const commandControls = {
    coopPaste: {
        enabled: () => coopPaste,
        set(value) {
            coopPaste = value;
        },
        status: () => "co-op auto answer copy/paste " + (coopPaste ? "enabled" : "disabled"),
    },
    autoDownloadJson: {
        enabled: () => autoDownloadJson.length > 0,
        set(value) {
            autoDownloadJson = value;
        },
        status: () => autoDownloadJson.length ? "auto download JSON enabled for: " + autoDownloadJson.join(", ") : "auto download JSON disabled",
    },
    printLoot: {
        enabled: () => printLoot,
        set(value) {
            printLoot = value;
        },
        status: () => "print loot " + (printLoot ? "enabled" : "disabled"),
        afterChange: saveSettings,
    },
    autoReady: {
        enabled: () => Boolean(autoReady),
        set(value) {
            autoReady = value;
        },
        status: () => `auto ready ${autoReady ? "enabled" : "disabled"}`,
        afterChange: () => checkAutoReady(),
    },
    autoStart: {
        enabled: () => autoStart.remaining !== 0,
        set(value) {
            cancelAutoStart();
            Object.assign(autoStart, value);
        },
        status: getAutoStartStatus,
        afterChange: () => checkAutoStart(),
    },
    autoPause: {
        enabled: () => Boolean(autoPause),
        set(value) {
            autoPause = value;
        },
        status: () => `auto pause ${autoPause ? "enabled" : "disabled"}`,
    },
    autoAcceptInvite: {
        enabled: () => Boolean(autoAcceptInvite),
        set(value) {
            autoAcceptInvite = value;
        },
        status: getAutoAcceptInviteStatus,
    },
    autoStatus: {
        enabled: () => Boolean(autoStatus),
        set(value) {
            autoStatus = value === "offline" ? "invisible" : value;
        },
        status: () => autoStatus ? `auto status set to ${autoStatus}` : "auto status removed",
    },
    autoKey: {
        enabled: () => Boolean(autoKey),
        set(value) {
            autoKey = value;
        },
        status: () => `auto key ${autoKey ? "enabled" : "disabled"}`,
    },
    autoThrow: {
        description: "Automatically send a quiz answer at a configured time each song.",
        enabled: () => autoThrow.time.length > 0,
        set(value) {
            autoThrow = value;
        },
        status: getAutoThrowStatus,
    },
    autoCopy: {
        enabled: () => Boolean(autoCopy),
        set(value) {
            autoCopy = value;
        },
        status: () => autoCopy ? `auto copying ${autoCopy}` : "auto copy disabled",
    },
    autoHost: {
        enabled: () => Boolean(autoHost),
        set(value) {
            autoHost = value;
        },
        status: () => autoHost ? `auto hosting ${autoHost}` : "auto host disabled",
        afterChange() {
            if (autoHost) checkAutoHost();
        },
    },
    autoVoteSkip: {
        enabled: () => autoVoteSkip.length > 0,
        set(value) {
            autoVoteSkip = value;
        },
        status: getAutoVoteSkipStatus,
    },
    autoVoteLobby: {
        enabled: () => Boolean(autoVoteLobby),
        set(value) {
            autoVoteLobby = value;
        },
        status: () => `auto vote lobby ${autoVoteLobby ? "enabled" : "disabled"}`,
    },
    autoMute: {
        description: "Automatically mute or unmute after a delay, toggle at listed times, or mute/unmute for a duration at a random point. Selecting a mode replaces the previous one.",
        enabled() {
            return autoMute.mute.length > 0
                || autoMute.unmute.length > 0
                || autoMute.toggle.length > 0
                || autoMute.randomMute !== null
                || autoMute.randomUnmute !== null;
        },
        set(value) {
            autoMute = value;
        },
        status: getAutoMuteStatus,
    },
    muteSubmit: {
        enabled: () => Boolean(muteSubmit),
        set(value) {
            muteSubmit = value;
        },
        status: () => `mute after answer submit ${muteSubmit ? "enabled" : "disabled"}`,
    },
    noAfkKick: {
        enabled: () => noAfkKick,
        unavailableReason: getNoAfkKickUnavailableReason,
        set(value) {
            noAfkKick = value;
        },
        status: () => `no AFK kick ${noAfkKick ? "enabled" : "disabled"}`,
        afterChange: applyNoAfkKick,
    },
    animatedAvatars: {
        enabled: () => animatedAvatars,
        set(value) {
            animatedAvatars = value;
        },
        status: () => `animated avatars ${animatedAvatars ? "enabled" : "disabled"}`,
        afterChange: applyAvatarAnimationPreference,
    },
    muteReplay: {
        enabled: () => Boolean(muteReplay),
        set(value) {
            muteReplay = value;
        },
        status: () => `mute during replay phase ${muteReplay ? "enabled" : "disabled"}`,
    },
    continueSample: {
        enabled: () => Boolean(continueSample),
        set(value) {
            continueSample = value;
        },
        status: () => `continue sample ${continueSample ? "enabled" : "disabled"}`,
    },
    loopVideo: {
        enabled: () => Boolean(loopVideo),
        set(value) {
            loopVideo = value;
        },
        status: () => `loop video ${loopVideo ? "enabled" : "disabled"}`,
    },
    dropdown: {
        enabled: () => Boolean(dropdown),
        set(value) {
            dropdown = value;
            if (!dropdown) autoCompleteController.hide();
        },
        status: () => `drop down ${dropdown ? "enabled" : "disabled"}`,
    }
};

// Each entry describes one command family; aliases share a handler
// Keep original text and whitespace available for commands with their own syntax
// Socket commands that share a response event are sent one at a time
const commandTasks = new Map();

const socialStatusAliases = {
    "1": "ONLINE", on: "ONLINE", online: "ONLINE",
    "2": "DO_NO_DISTURB", d: "DO_NO_DISTURB", dnd: "DO_NO_DISTURB", donotdisturb: "DO_NO_DISTURB",
    "3": "AWAY", a: "AWAY", away: "AWAY",
    "4": "INVISIBLE", off: "INVISIBLE", offline: "INVISIBLE", i: "INVISIBLE", inv: "INVISIBLE", invisible: "INVISIBLE",
};
const autoStatusValues = {
    ONLINE: "",
    DO_NO_DISTURB: "do not disturb",
    AWAY: "away",
    INVISIBLE: "invisible",
};
const hintAliases = {
    0: "", off: "", none: "", disable: "",
    1: 1, n: 1, name: 1,
    2: 2, i: 2, info: 2,
    3: 3, m: 3, mc: 3, multichoice: 3, multiplechoice: 3,
    4: 4, t: 4, tiny: 4, tinyvideo: 4,
    5: 5, b: 5, blur: 5, blurvideo: 5,
    6: 6, a: 6, audio: 6, sound: 6, song: 6,
};
const hintNames = {
    1: "name",
    2: "song info",
    3: "multiple choice",
    4: "tiny video",
    5: "blur video",
    6: "audio",
};
const seasonValues = {
    winter: 0, 0: 0,
    spring: 1, 1: 1,
    summer: 2, 2: 2,
    fall: 3, 3: 3,
};
const qualityAliases = {
    0: 0, mp3: 0, audio: 0, sound: 0,
    480: 480, "480p": 480,
    720: 720, "720p": 720,
};
const multichoiceValues = {
    1: 1, 2: 2, 3: 3, 4: 4,
    r: "random", random: "random",
};
const chatColorKeys = {
    self: "smColorSelfColor",
    friend: "smColorFriendColor",
    blocked: "smColorBlockedColor",
};
const nameFormatAliases = {
    l: "lower", low: "lower", lower: "lower", lowercase: "lower",
    u: "upper", up: "upper", upper: "upper", uppercase: "upper",
};
const playerModeAliases = {
    p: "player", player: "player", players: "player",
    op: "otherplayer", otherplayer: "otherplayer", otherplayers: "otherplayer",
    t: "teammate", teammate: "teammate", teammates: "teammate",
    ot: "otherteammate", otherteammate: "otherteammate", otherteammates: "otherteammate",
    s: "spectator", spec: "spectator", spectator: "spectator", spectators: "spectator",
};
const animeListModeAliases = {
    a: "anilist", ani: "anilist", anilist: "anilist",
    m: "mal", mal: "mal", myanimelist: "mal",
};

const rollOperations = [
    ...Object.entries({ player: "players", otherplayer: "other players", teammate: "teammates", otherteammate: "other teammates", spectator: "spectators" }).map(([mode, label]) => ({
        aliases: Object.keys(playerModeAliases).filter(alias => playerModeAliases[alias] === mode),
        usage: mode,
        run(context) {
            if (context.args.length !== 1) return context.reply("Use one player-selection option.", true);
            const names = getPlayerCandidates(mode);
            context.reply(names.length ? randomItem(names) : `no ${label}`);
        },
    })),
    {
        aliases: ["pt", "playerteam", "playerteams", "warlord", "warlords"], usage: "playerteam [count]",
        run: context => rollExistingTeams(context, "playerteam"),
    },
    {
        aliases: ["relay", "relays"], usage: "relay",
        run: context => rollExistingTeams(context, "relay"),
    },
    {
        aliases: ["team", "teams"], usage: "team [size]",
        run(context) {
            const { args, reply } = context;
            const players = getPlayerList();
            const size = parseBoundedInteger(args[1], 1, players.length);
            if (
                args.length !== 2
                || Number.isNaN(size)
            ) {
                return reply("Use a team size from 1 to the number of players.", true);
            }
            return queueRollReplies(context, buildRandomRollTeamLines(players, size), 200);
        },
    },
    ...["genre", "tag"].map(mode => ({
        aliases: [mode, mode + "s"], usage: `${mode} [count]`,
        run(context) {
            const { args, reply } = context;
            const names = Object.values(mode === "genre" ? idTranslator.genreNames : idTranslator.tagNames);
            const count = parseBoundedInteger(args[1] ?? 1, 1, names.length);
            if (
                args.length > 2
                || Number.isNaN(count)
            ) {
                return reply(`Use a count from 1 to ${names.length}.`, true);
            }
            reply(shuffleArray(names).slice(0, count).join(", "));
        },
    })),
    ...["anilist", "mal"].map(provider => ({
        aliases: Object.keys(animeListModeAliases).filter(alias => animeListModeAliases[alias] === provider),
        usage: `${provider} [username]`,
        async run(context) {
            const { args, reply } = context;
            if (args.length !== 2) return reply(`Use ${provider} followed by a username.`, true);
            const entries = await fetchProviderAnimeList(provider, args[1]);
            if (!entries.length) return reply("anime list is empty", true);
            const entry = randomItem(entries);
            if (provider === "anilist") {
                reply(getPreferredAnimeTitle(entry.media.title));
                return;
            }
            reply(entry.node.title);
        },
    })),
];
const rollOptionMap = new Map(rollOperations.flatMap(operation => operation.aliases.map(alias => [alias, operation])));
const rollUsage = ["/roll [number]", "/roll [low] [high]", ...rollOperations.map(operation => `/roll ${operation.usage}`), "/roll [choice, choice, ...]"];
const rollHelp = "Use one positive upper bound, two ordered integers, a supported mode (" + rollOperations.map(operation => operation.usage).join(", ") + "), or comma-separated choices.";

const sampleAliases = {
    s: 1, start: 1,
    m: 2, medium: 2, middle: 2,
    e: 3, end: 3,
};
const difficultyAliases = {
    easy: "e",
    medium: "m",
    hard: "h",
    all: "emh",
};
const songTypeAliases = {
    op: "o", opening: "o", openings: "o",
    ed: "e", ending: "e", endings: "e",
    in: "i", insert: "i", inserts: "i",
    all: "oei",
};
const songTypeCountAliases = {
    o: "openings", op: "openings", opening: "openings", openings: "openings",
    e: "endings", ed: "endings", ending: "endings", endings: "endings",
    i: "inserts", in: "inserts", insert: "inserts", inserts: "inserts",
    r: "random", random: "random",
    all: "all",
};
const selectionAliases = {
    w: "watched", watched: "watched",
    u: "unwatched", unwatched: "unwatched",
    r: "random", random: "random",
    all: "all",
};
const autoSkipAliases = {
    v: "valid", tv: "valid", valid: "valid", "team valid": "valid", teamvalid: "valid",
    c: "correct", correct: "correct", right: "correct",
    g: "guess", guess: "guess", guessing: "guess",
    r: "replay", replay: "replay",
};
const autoMuteUIOptions = {
    mute: "mute",
    unmute: "unmute",
    toggle: "toggle",
    "random mute": "randomMute",
    "random unmute": "randomUnmute"
};
const downloadBooleanAliases = {
    on: true, all: true, true: true, enable: true, enabled: true,
    off: false, none: false, false: false, disable: false, disabled: false,
};

const countOperations = [
    {
        aliases: ["online friend", "online friends"],
        usage: "online friends",
        read: () => countFriendsByPresence(true)
    },
    {
        aliases: ["offline friend", "offline friends"],
        usage: "offline friends",
        read: () => countFriendsByPresence(false)
    },
    {
        aliases: ["friend", "friends"],
        usage: "friends",
        read: () => getAllFriends().length
    },
    {
        aliases: ["blocked"],
        usage: "blocked",
        read: () => socialTab.blockedPlayers.length
    },
    {
        aliases: ["script", "scripts"],
        usage: "scripts",
        read: () => $("#installedListContainer h4").length
    },
    {
        aliases: ["note", "notes"],
        usage: "notes",
        read: () => xpBar.currentCreditCount
    },
    {
        aliases: ["ticket", "tickets"],
        usage: "tickets",
        read: () => xpBar.currentTicketCount
    },
    {
        aliases: ["token", "tokens"],
        usage: "tokens",
        read: () => storeWindow._avatarTokens
    },
    {
        aliases: ["rhythm"],
        usage: "rhythm",
        read: () => storeWindow._rhythm
    },
    {
        aliases: ["currency"],
        usage: "currency",
        read: () => `${xpBar.currentCreditCount} notes, ${xpBar.currentTicketCount} tickets, ${storeWindow._avatarTokens} tokens, ${storeWindow._rhythm} rhythm`
    },
    {
        aliases: ["avatar", "avatars", "skin", "skins"],
        usage: "avatars",
        read: () => Object.values(storeWindow.characterUnlockCount).reduce((sum, value) => sum + value, 0)
    },
    {
        aliases: ["all", "total"].flatMap(prefix => ["avatar", "avatars", "skin", "skins"].map(name => `${prefix} ${name}`)),
        usage: "all avatars",
        read() {
            const characters = storeWindow.topBar.characters;
            const outfits = characters.flatMap(character => character.avatars);
            return `${characters.length} characters, ${outfits.length} outfits, ${outfits.reduce((sum, avatar) => sum + avatar.colors.length, 0)} colors`;
        },
    },
    {
        aliases: ["emote", "emotes"],
        usage: "emotes",
        read: () => storeWindow.unlockedEmoteIds.length
    },
    {
        aliases: ["all", "total"].flatMap(prefix => ["emote", "emotes"].map(name => `${prefix} ${name}`)),
        usage: "all emotes",
        read: () => Object.keys(storeWindow.topBar.emotes.emoteMap).length,
    },
    ...["anilist", "mal"].map(provider => ({
        aliases: Object.keys(animeListModeAliases).filter(alias => animeListModeAliases[alias] === provider),
        usage: `${provider} username`,
        argumentCount: 1,
        argumentError: `Use ${provider} followed by a username.`,
        read: async username => (await fetchProviderAnimeList(provider, username)).length,
    })),
];
const countOptionMap = new Map(countOperations.flatMap(operation => operation.aliases.map(alias => [alias.replace(/\s+/g, ""), operation])));
const countUsage = countOperations.map(operation => `/count ${operation.usage}`);
const countHelp = "Options: " + countOperations.map(operation => operation.usage).join(", ");

const dailyQuestAliases = {
    d: "detect", detect: "detect", auto: "detect",
    r: "random", random: "random",
    k: "kutd", kutd: "kutd", keepinguptodate: "kutd",
    op: "OP", ops: "OP",
    ed: "ED", eds: "ED",
    in: "IN", ins: "IN",
};

const videoOperations = [
    {
        aliases: ["replay", "r"], usage: "replay [seconds]", player: true,
        async run(context, player) {
            const { args, argsLower, reply } = context;
            const start = args.length === 1 ? undefined : parseBoundedNumber(argsLower[1], 0);
            if (
                args.length > 2
                || (args.length > 1 && Number.isNaN(start))
            ) {
                return reply("Use a nonnegative replay start time.", true);
            }
            if (!player || player.encrypted) return;
            if (start === undefined) {
                player.replayVideo();
                return;
            }

            await player._awaitPendingPlay();
            if (quizVideoController.getCurrentPlayer() !== player) return;
            player.player.pause();
            player.player.currentTime(start);
            player.unpauseVideo();
            player.updateVolume(player.videoVolume);
        },
    },
    {
        aliases: ["pause", "stop"],
        usage: "pause", player: true,
        run(context, player) { if (player) player.pauseVideo(); }
    },
    {
        aliases: ["play", "start"],
        usage: "play", player: true,
        run(context, player) { if (player) player.unpauseVideo(); }
    },
    {
        aliases: ["loop"],
        usage: "loop",
        run(context) { applyCommandControl("loopVideo", !loopVideo, context); }
    },
    {
        aliases: ["speed"],
        usage: "speed [number or low high]",
        player: true,
        run(context, player) {
            const { args, reply } = context;
            if (args.length === 1) {
                videoSpeed = [];
                return reply("song playback speed set to default", true);
            }
            const speeds = args.slice(1).map(value => parseBoundedNumber(value, 0.0625, 16));
            if (speeds.length > 2 || speeds.some(Number.isNaN) || (speeds.length === 2 && speeds[0] > speeds[1])) {
                return reply("Use one speed or an ordered pair between 0.0625 and 16.", true);
            }
            if (player?.encrypted) {
                videoSpeed = [];
                return reply("disabled for encrypted links", true);
            }
            videoSpeed = speeds;
            reply(speeds.length === 1 ? `song playback speed set to ${speeds[0]}` : `song playback speed set to random # between ${speeds[0]} - ${speeds[1]}`, true);
        },
    },
    {
        aliases: ["blur"],
        usage: "blur [pixels]",
        run(context) {
            const { args, argsLower, reply } = context;
            if (args.length === 1) {
                videoBlur = null;
                reply("Blur mode: blur override disabled", true);
            }
            else if (args.length === 2) {
                const value = parseBoundedInteger(argsLower[1]);
                if (
                    Number.isNaN(value)
                    || value < 0
                ) {
                    return reply("Blur must be a nonnegative whole number.", true);
                }
                videoBlur = value;
                reply(`Blur mode: gaussian blur set to ${value}px`, true);
            }
            else return;
            applyStyles();
        },
    },
    {
        aliases: ["crop"],
        usage: "crop [percentage]",
        run(context) {
            const { args, argsLower, reply } = context;
            if (args.length === 1) {
                videoCrop = null;
                reply("Tiny video mode: hole size reset to default", true);
            }
            else if (args.length === 2) {
                const value = parseBoundedNumber(argsLower[1]);
                if (
                    Number.isNaN(value)
                    || value <= 0
                    || value > 100
                ) {
                    return reply("Tiny video mode: hole size must be between 1 and 100", true);
                }
                videoCrop = value;
                reply(`Tiny video mode: hole size set to ${value}%`, true);
            }
            else return;
            applyStyles();
        },
    },
    {
        aliases: ["scale"],
        usage: "scale [multiplier]",
        run(context) {
            const { args, argsLower, reply } = context;
            if (args.length === 1) {
                videoScale = null;
                reply("Tiny video mode: scale reset to default (2.5x)", true);
            }
            else if (args.length === 2) {
                const value = parseBoundedNumber(argsLower[1]);
                if (
                    Number.isNaN(value)
                    || value <= 0
                    || value >= 10
                ) {
                    return reply("Tiny video mode: scale multiplier must be between 0x and 10x", true);
                }
                videoScale = value;
                reply(`Tiny video mode: scale multiplier set to ${value}x`, true);
            }
            else return;
            applyStyles();
        },
    },
    {
        aliases: ["startpoint", "sp"],
        usage: "startpoint",
        read: player => player.startPoint
    },
    {
        aliases: ["length", "len", "duration"],
        usage: "length",
        read: player => formatPlaybackTime(player.$player[0].duration)
    },
    {
        aliases: ["link", "url", "src"],
        usage: "link",
        read: player => player.$player[0].src
    },
    {
        aliases: ["resolution", "res"],
        usage: "resolution",
        read: player => player.resolution || "mp3"
    },
    {
        aliases: ["host"],
        usage: "host",
        read: player => getVideoHostLabel(player.currentVideoUrl)
    },
    {
        aliases: ["info"],
        usage: "info",
        read(player) {
            const video = player.$player[0];
            return `${getVideoHostLabel(player.currentVideoUrl)} ${player.resolution || "mp3"} ${formatPlaybackTime(video.currentTime)} / ${formatPlaybackTime(video.duration)}`;
        },
    },
];
const videoOptionMap = new Map(videoOperations.flatMap(operation => operation.aliases.map(alias => [alias, operation])));
const videoUsage = videoOperations.map(operation => `/video ${operation.usage}`);
const videoHelp = "Options: " + videoOperations.map(operation => operation.usage).join(", ");
let persistSettingNames;
const persistBooleanAliases = {
    t: true, true: true, on: true, yes: true, 1: true,
    f: false, false: false, off: false, no: false, 0: false
};

const animeListProviders = {
    a: {
        aliases: ["a", "ani", "anilist"],
        label: "anilist",
        selector: "#aniListUserNameInput",
        updated: "#aniListLastUpdateDate",
        listType: "ANILIST"
    },
    m: {
        aliases: ["m", "mal", "myanimelist"],
        label: "myanimelist",
        selector: "#malUserNameInput",
        updated: "#malLastUpdateDate",
        listType: "MAL"
    },
    k: {
        aliases: ["k", "kitsu"],
        label: "kitsu",
        selector: "#kitsuUserNameInput",
        updated: "#kitsuLastUpdated",
        listType: "KITSU"
    },
    o: {
        aliases: ["o", "oshi", "animeoshi"],
        label: "animeoshi",
        selector: "#animeOshiUserNameInput",
        updated: "#animeOshiLastUpdateDate",
        listType: "ANIME_OSHI"
    },
};
const animeListProviderAliases = new Map(Object.entries(animeListProviders).flatMap(([key, provider]) => provider.aliases.map(alias => [alias, key])));
const animeListActionAliases = {
    s: "status", status: "status",
    off: "clear", clear: "clear", remove: "clear", delete: "clear"
};
const animeListUsage = ["/list [a|m|k|o] [username] [wchdp|all|none]", "/list status", "/list off"];
const animeListHelp = "Use " + animeListUsage.join(", ") + ".";

// === Command definitions and dispatch ===

// Put the primary spelling first for the picker. Examples pair arguments with a description so the browser can add the current prefix.
const commandRegistry = [
    {
        aliases: ["players"],
        description: "List players, optionally in lowercase or uppercase.",
        category: "Room and quiz",
        usage: ["/players [lower | upper]"],
        examples: [["upper", "List player names in uppercase"]],
        run(context) {
            const { argsLower, reply } = context;
            reply(formatNameList(getPlayerList(), argsLower[0]).join(", "));
        },
    },
    {
        aliases: ["spectators"],
        description: "List spectators, optionally in lowercase or uppercase.",
        category: "Room and quiz",
        usage: ["/spectators [lower | upper]"],
        examples: [["lower", "List spectator names in lowercase"]],
        run(context) {
            const { argsLower, reply } = context;
            reply(formatNameList(getSpectatorList(), argsLower[0]).join(", "));
        },
    },
    {
        aliases: ["teammates"],
        description: "List teammates for yourself, a player, or a team number.",
        category: "Room and quiz",
        usage: ["/teammates [player or team number] [lower | upper]"],
        examples: [
            ["", "List your team"],
            ["2 upper", "List team 2 in uppercase"],
        ],
        run(context) {
            const { args, argsLower, reply } = context;
            if (args.length > 2) return reply("Use [player or team number] [lower or upper].", true);
            let team = getTeamNumber(selfName);
            let mode = argsLower[1];
            if (args.length === 1 && getOptionByAlias(nameFormatAliases, argsLower[0])) mode = argsLower[0];
            else if (args.length) team = isPlayer(args[0]) ? getTeamNumber(args[0]) : parseBoundedInteger(args[0]);
            if (!Number.isInteger(team)) return reply("player or team not found", true);
            if (
                mode !== undefined
                && !getOptionByAlias(nameFormatAliases, mode)
            ) {
                return reply("Use lower or upper formatting.", true);
            }
            const names = getTeamList(team);
            reply(names.length ? formatNameList(names, mode).join(", ") : "no teammates");
        },
    },
    {
        aliases: ["teamnumber", "teamnum"],
        description: "Show the team number of a player.",
        category: "Room and quiz",
        usage: ["/teamnumber [player]"],
        examples: [
            ["", "Show your team number"],
            ["Hibiki", "Find Hibiki’s team"],
        ],
        run(context) {
            const { argsLower, reply } = context;
            reply(getTeamNumber(argsLower[0] || selfName));
        },
    },
    {
        aliases: ["roll"],
        description: "Roll integers, choose players or anime, sample genres/tags, or randomize teams and relay orders.",
        category: "Chat",
        usage: rollUsage,
        examples: [
            ["6", "Roll a six-sided die"],
            ["3 10", "Roll from 3 through 10"],
            ["red, blue, green", "Pick one color"],
        ],
        async run(context) {
            const { args, argsLower, argsText, reply } = context;
            if (!args.length) return reply(rollHelp, true);
            if (argsText.includes(",")) {
                const choices = argsText.split(",").map(value => value.trim()).filter(Boolean);
                if (choices.length < 2) return reply("Use at least two comma-separated choices.", true);
                return reply(randomItem(choices));
            }
            const bounds = parseRollBounds(args);
            if (bounds) return reply(`rolls ${randomIntInc(...bounds)}`);
            const operation = rollOptionMap.get(argsLower[0]);
            if (operation) return operation.run(context);
            reply(rollHelp, true);
        },
    },
    {
        aliases: ["shuffle"],
        description: "Shuffle teams, a list of names or your own comma-separated choices.",
        category: "Chat",
        usage: ["/shuffle [players | spectators | teammates [team number]]", "/shuffle <item, item, ...>"],
        examples: [
            ["", "Shuffle teams"],
            ["players", "Shuffle the player list"],
            ["red, blue, green", "Shuffle three colors"],
        ],
        run(context) {
            const { args, argsLower, argsText, reply } = context;
            if (!args.length) return lobby.shuffleTeams();
            const mode = getOptionByAlias(playerModeAliases, argsLower[0]);
            let names;
            if (["player", "spectator", "teammate"].includes(mode) && !argsText.includes(",")) {
                if (args.length > (mode === "teammate" ? 2 : 1)) {
                    return reply("Use players, spectators, teammates [team number], or comma-separated choices.", true);
                }
                const team = args.length === 2 ? parseBoundedInteger(args[1]) : getTeamNumber(selfName);
                if (mode === "teammate" && !Number.isInteger(team)) return reply("invalid team number", true);
                names = getPlayerCandidates(mode, team);
            }
            else names = argsText.split(",").map(value => value.trim()).filter(Boolean);
            if (!names.length) return reply("no candidates to shuffle", true);
            if (names.length === 1) return reply("Use at least two candidates to shuffle.", true);
            reply(shuffleArray(names).join(", "));
        },
    },
    {
        aliases: ["calc", "math"],
        description: "Calculate a math expression.",
        category: "Chat",
        usage: ["/calc <expression>"],
        examples: [["(12 + 8) / 4", "Add 12 and 8, then divide by 4 to get 5"]],
        run(context) {
            const { argsText, reply } = context;
            reply(calc(argsText));
        },
    },
    {
        aliases: ["roomsize", "rs", "size"],
        description: "Set the room’s player limit to at least 2.",
        category: "Room settings",
        usage: ["/roomsize <player limit>"],
        examples: [["8", "Allow up to 8 players"]],
        run(context) {
            if (context.args.length !== 1) return context.reply("Use one room size of at least 2.", true);
            const { argsLower } = context;
            const option = parseBoundedInteger(argsLower[0], 2);
            if (Number.isNaN(option)) return context.reply("invalid number", true);
            return changeGameSettings({ roomSize: option });
        },
    },
    {
        aliases: ["loot", "looting"],
        description: "Change to looting mode with inventory size and looting time.",
        category: "Room settings",
        usage: ["/loot [inventory size] [seconds]"],
        examples: [
            ["", "Switch to looting mode"],
            ["10 60", "Allow 10 items and 60 seconds to loot"],
        ],
        run(context) {
            if (context.args.length > 2) {
                return context.reply("Use /loot [inventory size] [looting time].", true);
            }
            const { args, argsLower } = context;
            if (args.length === 0) {
                return changeGameSettings({ showSelection: 2 });
            }
            else if (args.length === 1) {
                const inventorySize = parseBoundedInteger(argsLower[0], 1);
                if (Number.isNaN(inventorySize)) return context.reply("invalid number", true);
                return changeGameSettings(settings => {
                    settings.showSelection = 2;
                    settings.inventorySize.randomOn = false;
                    settings.inventorySize.standardValue = inventorySize;
                    return { showSelection: settings.showSelection, inventorySize: settings.inventorySize };
                });
            }
            else if (args.length === 2) {
                const inventorySize = parseBoundedInteger(argsLower[0], 1);
                if (Number.isNaN(inventorySize)) return context.reply("invalid number", true);
                const lootingTime = parseBoundedInteger(argsLower[1], 1);
                if (Number.isNaN(lootingTime)) return context.reply("invalid number", true);
                return changeGameSettings(settings => {
                    settings.showSelection = 2;
                    settings.inventorySize.randomOn = false;
                    settings.inventorySize.standardValue = inventorySize;
                    settings.lootingTime.randomOn = false;
                    settings.lootingTime.standardValue = lootingTime;
                    return { showSelection: settings.showSelection, inventorySize: settings.inventorySize, lootingTime: settings.lootingTime };
                });
            }
        },
    },
    {
        aliases: ["type", "t", "types", "songtype", "songtypes"],
        description: "Choose song types by name or combine o, e and i for openings, endings and inserts. Add a count to set a quota.",
        category: "Room settings",
        usage: ["/type <openings | endings | inserts | all | oei>", "/type <type> <count>"],
        examples: [
            ["oe", "Use openings and endings"],
            ["openings 10", "Set the opening count to 10"],
            ["all", "Enable every song type"],
        ],
        run(context) {
            const { args, argsLower, reply } = context;
            if (args.length === 1) {
                const flags = parseAliasOrFlags(argsLower[0], songTypeAliases, "oei");
                if (flags === undefined) {
                    return reply("Use openings, endings, inserts, all, or a combination of o/e/i.", true);
                }
                return changeGameSettings(settings => {
                    settings.songType.standardValue = { openings: flags.includes("o"), endings: flags.includes("e"), inserts: flags.includes("i") };
                    settings.songType.advancedValue = { openings: 0, endings: 0, inserts: 0, random: settings.numberOfSongs };
                    return { songType: settings.songType };
                });
            }
            const option = getOptionByAlias(songTypeCountAliases, argsLower[0]);
            const count = parseBoundedInteger(args[1], 0);
            if (args.length !== 2 || option === undefined || Number.isNaN(count)) {
                return reply("Use a song type and a nonnegative count, or a song-type selection.", true);
            }
            return changeGameSettings(settings => {
                const options = option === "all" ? ["openings", "endings", "inserts", "random"] : [option];
                for (const key of options) settings.songType.advancedValue[key] = count;
                return { songType: settings.songType };
            });
        },
    },
    {
        aliases: ["random"],
        description: "Change selection type to random.",
        category: "Room settings",
        usage: ["/random"],
        run(context) {
            return changeGameSettings(settings => {
                settings.songSelection.standardValue = 1;
                settings.songSelection.advancedValue = { random: settings.numberOfSongs, unwatched: 0, watched: 0 };
                return { songSelection: settings.songSelection };
            });
        },
    },
    {
        aliases: ["unwatched"],
        description: "Change selection type to unwatched.",
        category: "Room settings",
        usage: ["/unwatched"],
        run(context) {
            return changeGameSettings(settings => {
                settings.songSelection.standardValue = 2;
                settings.songSelection.advancedValue = { random: 0, unwatched: settings.numberOfSongs, watched: 0 };
                return { songSelection: settings.songSelection };
            });
        },
    },
    {
        aliases: ["watched"],
        description: "Change selection type to watched.",
        category: "Room settings",
        usage: ["/watched"],
        run(context) {
            return changeGameSettings(settings => {
                settings.songSelection.standardValue = 3;
                settings.songSelection.advancedValue = { random: 0, unwatched: 0, watched: settings.numberOfSongs };
                return { songSelection: settings.songSelection };
            });
        },
    },
    {
        aliases: ["songselection", "selection"],
        description: "Configure random, watched, and unwatched song selection.",
        category: "Room settings",
        usage: ["/songselection <random | watched | unwatched | all> <count>"],
        examples: [
            ["watched 10", "Set the watched count to 10"],
            ["random 5", "Set the random count to 5"],
        ],
        run(context) {
            const option = getOptionByAlias(selectionAliases, context.argsLower[0]);
            const count = parseBoundedInteger(context.args[1], 0);
            if (
                context.args.length !== 2
                || option === undefined
                || Number.isNaN(count)
            ) {
                return context.reply("Use random, watched, unwatched, or all followed by a nonnegative count.", true);
            }
            return changeGameSettings(settings => {
                const options = option === "all" ? ["watched", "unwatched", "random"] : [option];
                for (const key of options) settings.songSelection.advancedValue[key] = count;
                return { songSelection: settings.songSelection };
            });
        },
    },
    {
        aliases: ["guesstime", "gt", "time"],
        description: "Set the time available to guess each song.",
        category: "Room settings",
        usage: ["/guesstime <seconds | low-high>"],
        examples: [
            ["15", "Allow 15 seconds per guess"],
            ["10-20", "Randomize between 10 and 20 seconds"],
        ],
        run(context) {
            const values = parseIntegerRange(context.optionsText, 1, Number.MAX_SAFE_INTEGER);
            if (!values) return context.reply("Use one valid integer or an ascending integer range.", true);
            return changeGameSettings(settings => {
                settings.guessTime.randomOn = values.length === 2;
                if (values.length === 1) settings.guessTime.standardValue = values[0];
                else settings.guessTime.randomValue = values;
                return { guessTime: settings.guessTime };
            });
        },
    },
    {
        aliases: ["extraguesstime", "egt", "extratime", "etime"],
        description: "Set the extra guessing time for each song.",
        category: "Room settings",
        usage: ["/extraguesstime <seconds | low-high>"],
        examples: [
            ["5", "Add 5 seconds per guess"],
            ["2-4", "Add a random 2 to 4 seconds"],
        ],
        run(context) {
            const values = parseIntegerRange(context.optionsText, 0, Number.MAX_SAFE_INTEGER);
            if (!values) return context.reply("Use one valid integer or an ascending integer range.", true);
            return changeGameSettings(settings => {
                settings.extraGuessTime.randomOn = values.length === 2;
                if (values.length === 1) settings.extraGuessTime.standardValue = values[0];
                else settings.extraGuessTime.randomValue = values;
                return { extraGuessTime: settings.extraGuessTime };
            });
        },
    },
    {
        aliases: ["sample", "sp", "samplepoint", "startpoint"],
        description: "Choose where each song sample begins.",
        category: "Room settings",
        usage: ["/sample <start | medium | end | percentage | low-high>"],
        examples: [
            ["start", "Play from the start"],
            ["50", "Start halfway through"],
            ["20-80", "Randomize the start within this range"],
        ],
        run(context) {
            const named = getOptionByAlias(sampleAliases, context.optionsText);
            const values = named === undefined ? parseIntegerRange(context.optionsText, 0, 100) : undefined;
            if (
                named === undefined
                && !values
            ) {
                return context.reply("Use start, medium, end, or an ascending percentage range from 0–100.", true);
            }
            return changeGameSettings(settings => {
                settings.samplePoint.randomOn = named === undefined;
                if (named !== undefined) settings.samplePoint.standardValue = named;
                else settings.samplePoint.randomValue = values.length === 1 ? [values[0], values[0]] : values;
                return { samplePoint: settings.samplePoint };
            });
        },
    },
    {
        aliases: ["lives"],
        description: "Switch to lives mode and set the starting lives.",
        category: "Room settings",
        usage: ["/lives <1–5>"],
        examples: [["3", "Start each player with 3 lives"]],
        run(context) {
            if (context.args.length !== 1) return context.reply("Use one life count from 1–5.", true);
            const { argsLower, reply } = context;
            const option = parseBoundedInteger(argsLower[0]);
            if (
                !Number.isInteger(option)
                || option < 1
                || option > 5
            ) {
                return reply("lives must be 1-5", true);
            }
            return changeGameSettings({ scoreType: quiz.SCORE_TYPE_IDS.LIVES, lives: option });
        },
    },
    {
        aliases: ["boss"],
        description: "Switch to boss mode with optional custom settings.",
        category: "Room settings",
        usage: ["/boss [lives powerups maxSongs]"],
        examples: [
            ["", "Switch to boss mode"],
            ["3 2 20", "Use 3 lives, 2 powerups and at most 20 songs"],
        ],
        run(context) {
            const { args, reply } = context;
            if (!args.length) return changeGameSettings({ scoreType: quiz.SCORE_TYPE_IDS.BOSS });
            const values = args.map(value => parseBoundedInteger(value, 0));
            if (
                args.length !== 3
                || values.some(Number.isNaN)
                || values[0] < 1
                || values[2] < 1
            ) {
                return reply("Use positive lives and song counts, and nonnegative powerups: /boss lives powerups maxsongs.", true);
            }
            return changeGameSettings({ scoreType: quiz.SCORE_TYPE_IDS.BOSS, bossLives: values[0], bossPowerUps: values[1], bossMaxSongs: values[2] });
        },
    },
    {
        aliases: ["hint"],
        description: "Change to hint mode.",
        category: "Room settings",
        usage: ["/hint"],
        run(context) {
            const { args } = context;
            if (args.length === 0) {
                return changeGameSettings({ scoreType: quiz.SCORE_TYPE_IDS.HINT });
            }
        },
    },
    {
        aliases: ["teamsize", "team"],
        description: "Set the number of players on each team.",
        category: "Room settings",
        usage: ["/teamsize <players per team>"],
        examples: [["4", "Set teams of 4"]],
        run(context) {
            if (context.args.length !== 1) return context.reply("Use one positive team size.", true);
            const { argsLower, reply } = context;
            const option = parseBoundedInteger(argsLower[0], 1);
            if (Number.isNaN(option)) return reply("invalid number", true);
            return changeGameSettings({ teamSize: option });
        },
    },
    {
        aliases: ["songs", "n", "numsongs"],
        description: "Set the number of songs in the quiz.",
        category: "Room settings",
        usage: ["/songs <count>"],
        examples: [["20", "Play 20 songs"]],
        run(context) {
            if (context.args.length !== 1) return context.reply("Use one positive song count.", true);
            const { argsLower, reply } = context;
            const option = parseBoundedInteger(argsLower[0], 1);
            if (Number.isNaN(option)) return reply("invalid number", true);
            return changeGameSettings({ numberOfSongs: option });
        },
    },
    {
        aliases: ["difficulty", "d", "dif"],
        description: "Choose easy, medium or hard songs by combining e, m and h, or enter a percentage range.",
        category: "Room settings",
        usage: ["/difficulty <easy | medium | hard | emh | percentage | low-high>"],
        examples: [
            ["em", "Include easy and medium songs"],
            ["30-70", "Use a difficulty range of 30% to 70%"],
        ],
        run(context) {
            const flags = parseAliasOrFlags(context.optionsText, difficultyAliases, "emh");
            const values = flags === undefined ? parseIntegerRange(context.optionsText, 0, 100) : undefined;
            if (
                flags === undefined
                && !values
            ) {
                return context.reply("Use easy, medium, hard, a combination of e/m/h, or an ascending percentage range from 0–100.", true);
            }
            return changeGameSettings(settings => {
                settings.songDifficulity.advancedOn = flags === undefined;
                if (flags !== undefined) {
                    settings.songDifficulity.standardValue = { easy: flags.includes("e"), medium: flags.includes("m"), hard: flags.includes("h") };
                }
                else settings.songDifficulity.advancedValue = values.length === 1 ? [values[0], values[0]] : values;
                return { songDifficulity: settings.songDifficulity };
            });
        },
    },
    {
        aliases: ["year", "years"],
        description: "Filter anime by release year.",
        category: "Room settings",
        usage: ["/year [year | first-last]"],
        examples: [
            ["2020", "Only include anime from 2020"],
            ["2010-2019", "Include the 2010s"],
            ["", "Reset the vintage filter"],
        ],
        run(context) {
            if (!context.args.length) {
                return changeGameSettings({ vintage: hostModal.DEFUALT_SETTINGS.vintage });
            }
            const values = parseIntegerRange(context.optionsText);
            if (!values) return context.reply("Use one year or an ascending year range.", true);
            return changeGameSettings(settings => {
                settings.vintage.advancedValueList = [];
                settings.vintage.standardValue = { years: values.length === 1 ? [values[0], values[0]] : values, seasons: [0, 3] };
                return { vintage: settings.vintage };
            });
        },
    },
    {
        aliases: ["season", "seasons"],
        description: "Filter releases by season from winter through fall.",
        category: "Room settings",
        usage: ["/season [season | first-last]"],
        examples: [
            ["spring", "Only include spring releases"],
            ["winter-summer", "Include winter through summer"],
            ["", "Include every season"],
        ],
        run(context) {
            const parts = context.args.length ? parseRangeEndpoints(context.optionsText) : ["winter", "fall"];
            const values = parts?.map(value => getOptionByAlias(seasonValues, value));
            if (
                !values
                || values.some(value => value === undefined)
            ) {
                return context.reply("Use winter, spring, summer, fall, or two season endpoints.", true);
            }
            return changeGameSettings(settings => {
                settings.vintage.advancedValueList = [];
                settings.vintage.standardValue.seasons = values.length === 1 ? [values[0], values[0]] : values;
                return { vintage: settings.vintage };
            });
        },
    },
    {
        aliases: ["vintage"],
        description: "Filter releases by season and year.",
        category: "Room settings",
        usage: ["/vintage [season year] [- season year]"],
        examples: [
            ["fall 2020", "Only include fall 2020"],
            ["spring 2015 - fall 2020", "Include both seasons and everything between"],
            ["", "Reset the vintage filter"],
        ],
        run(context) {
            if (!context.args.length) {
                return changeGameSettings({ vintage: hostModal.DEFUALT_SETTINGS.vintage });
            }
            const match = /^(\S+)\s+(\d+)(?:(?:\s*[-,]\s*|\s+)(\S+)\s+(\d+))?$/.exec(context.optionsText);
            if (!match) {
                return context.reply("Use season year, optionally followed by a second season year.", true);
            }
            const seasons = [getOptionByAlias(seasonValues, match[1]), getOptionByAlias(seasonValues, match[3] ?? match[1])];
            const years = [parseBoundedInteger(match[2], 0), parseBoundedInteger(match[4] ?? match[2], 0)];
            if (
                seasons.some(value => value === undefined)
                || years.some(Number.isNaN)
            ) {
                return context.reply("Use valid seasons and integer years.", true);
            }
            if (
                years[0] > years[1]
                || (years[0] === years[1] && seasons[0] > seasons[1])
            ) {
                return context.reply("Use an ascending vintage range.", true);
            }
            return changeGameSettings(settings => {
                settings.vintage.advancedValueList = [];
                settings.vintage.standardValue = { years, seasons };
                return { vintage: settings.vintage };
            });
        },
    },
    {
        aliases: ["genre", "genres"],
        description: "Filter genres by name or ID. Prefix an entry with + to include, - to exclude, or ~ to make it optional. Unmarked entries are included.",
        category: "Room settings",
        usage: ["/genre [name or ID, ...]"],
        examples: [
            ["action, +comedy", "Include Action and Comedy"],
            ["-horror", "Exclude Horror"],
            ["~action, ~comedy", "Mark Action and Comedy as optional"],
            ["", "Clear the genre filter"],
        ],
        run: context => applyRoomFilter(context, "genre", idTranslator.genreNames),
    },
    {
        aliases: ["tag", "tags"],
        description: "Filter tags by name or ID. Prefix an entry with + to include, - to exclude, or ~ to make it optional. Unmarked entries are included.",
        category: "Room settings",
        usage: ["/tag [name or ID, ...]"],
        examples: [
            ["+non-fiction", "Include the Non-fiction tag"],
            ["-isekai", "Exclude the Isekai tag"],
            ["~isekai, ~parody", "Mark Isekai and Parody as optional"],
            ["", "Clear the tag filter"],
        ],
        run: context => applyRoomFilter(context, "tags", idTranslator.tagNames),
    },
    {
        aliases: ["playerscore", "pscore"],
        description: "Change the player score filter in quiz settings.",
        category: "Room settings",
        usage: ["/playerscore <1–10 | low-high>"],
        examples: [["7-10", "Include player scores of 7 or higher"]],
        run(context) {
            const values = parseIntegerRange(context.optionsText, 1, 10);
            if (!values) {
                return context.reply("Use one valid integer or an ascending integer range from 1–10.", true);
            }
            return changeGameSettings(settings => {
                settings.playerScore.advancedOn = false;
                settings.playerScore.standardValue = values.length === 1 ? [values[0], values[0]] : values;
                return { playerScore: settings.playerScore };
            });
        },
    },
    {
        aliases: ["animescore", "ascore"],
        description: "Change the anime score filter in quiz settings.",
        category: "Room settings",
        usage: ["/animescore <1–10 | low-high>"],
        examples: [["8-10", "Include anime scores of 8 or higher"]],
        run(context) {
            const values = parseIntegerRange(context.optionsText, 1, 10);
            if (!values) {
                return context.reply("Use one valid integer or an ascending integer range from 1–10.", true);
            }
            return changeGameSettings(settings => {
                settings.animeScore.advancedOn = false;
                settings.animeScore.standardValue = values.length === 1 ? [values[0], values[0]] : values;
                return { animeScore: settings.animeScore };
            });
        },
    },
    {
        aliases: ["skip"],
        description: "Vote skip on current song.",
        category: "Room and quiz",
        usage: ["/skip"],
        pickerAvailable: type => type === "chat" && quiz.inQuiz,
        run(context) {
            voteToSkip();
        },
    },
    {
        aliases: ["pause"],
        description: "Pause/unpause game.",
        category: "Room and quiz",
        usage: ["/pause"],
        pickerAvailable: type => type === "chat" && quiz.inQuiz && quiz.isHost,
        run(context) {
            if (!quiz.inQuiz) return;
            requestQuizPause();
        },
    },
    {
        aliases: ["mutereplay", "mr"],
        description: "Mute song when the replay starts.",
        category: "Playback",
        usage: ["/mutereplay"],
        controlName: "muteReplay",
        control: commandControls.muteReplay,
        run(context) {
            applyCommandControl("muteReplay", !muteReplay, context);
        },
    },
    {
        aliases: ["mutesubmit", "ms"],
        description: "Mute song when you submit your answer.",
        category: "Playback",
        usage: ["/mutesubmit"],
        controlName: "muteSubmit",
        control: commandControls.muteSubmit,
        run(context) {
            applyCommandControl("muteSubmit", !muteSubmit, context);
        },
    },
    {
        aliases: ["noafkkick"],
        description: "Prevent disconnects and host removal for being idle.",
        category: "Automation",
        usage: ["/noafkkick"],
        controlName: "noAfkKick",
        control: commandControls.noAfkKick,
        run(context) {
            applyCommandControl("noAfkKick", !noAfkKick, context);
        },
    },
    {
        aliases: ["animatedavatars"],
        description: "Enable avatar animations or display static poses.",
        usage: ["/animatedavatars [on | off]"],
        examples: [
            ["on", "Play avatar animations"],
            ["off", "Show static poses"],
        ],
        controlName: "animatedAvatars",
        control: commandControls.animatedAvatars,
        run(context) {
            const { args, argsLower, reply } = context;
            let enabled = !animatedAvatars;
            if (args.length) {
                if (args.length !== 1 || !["on", "off"].includes(argsLower[0])) {
                    return reply("Use /animatedavatars [on|off].", true);
                }
                enabled = argsLower[0] === "on";
            }
            applyCommandControl("animatedAvatars", enabled, context);
        },
    },
    {
        aliases: ["autovoteskip", "avs", "asv", "autoskip"],
        description: "Vote to skip after a delay, a valid team answer or a correct answer. Use guess or replay to toggle AMQ’s built-in skip options.",
        category: "Automation",
        usage: ["/autovoteskip [seconds | low-high | valid | correct]", "/autovoteskip <guess | replay>"],
        examples: [
            ["", "Toggle instant skipping"],
            ["2-4", "Wait a random 2 to 4 seconds"],
            ["valid", "Wait for a valid team answer"],
            ["correct", "Skip only correct answers"],
            ["replay", "Toggle AMQ’s replay skip setting"],
        ],
        controlName: "autoVoteSkip",
        control: commandControls.autoVoteSkip,
        run(context) {
            const { args, optionsText, reply } = context;
            const mode = getOptionByAlias(autoSkipAliases, optionsText);
            if (args.length === 0) {
                applyCommandControl("autoVoteSkip", autoVoteSkip.length ? [] : [0], context, () => `auto vote skip ${autoVoteSkip.length ? "enabled" : "disabled"}`);
            }
            else if (mode === "valid") {
                applyCommandControl("autoVoteSkip", "valid", context, () => `auto vote skip after first valid answer on team enabled`);
            }
            else if (mode === "correct") {
                applyCommandControl("autoVoteSkip", "correct", context, () => `auto vote skip correct answers only${options.autoVoteSkipReplay ? " (please disable replay phase skip in settings)" : ""}`);
            }
            else if (mode === "guess") {
                const option = !options.$AUTO_VOTE_GUESS.prop("checked");
                options.$AUTO_VOTE_GUESS.prop("checked", option);
                options.updateAutoVoteSkipGuess();
                reply(`auto vote skip guess phase ${option ? "enabled" : "disabled"}`, true);
            }
            else if (mode === "replay") {
                const option = !options.$AUTO_VOTE_REPLAY.prop("checked");
                options.$AUTO_VOTE_REPLAY.prop("checked", option);
                options.updateAutoVoteSkipReplay();
                reply(`auto vote skip replay phase ${option ? "enabled" : "disabled"}`, true);
            }
            else {
                const time = parseTimeListMs(optionsText);
                if (
                    !time
                    || (time.length === 2 && time[0] === time[1])
                ) {
                    return reply("Use one nonnegative time or an increasing pair of times.", true);
                }
                applyCommandControl("autoVoteSkip", time, context, () => `auto vote skip after ${time.map(value => value / 1000).join("-")} seconds`);
            }
        },
    },
    {
        aliases: ["autokey", "ak", "autosubmit"],
        description: "Automatically send quiz answer on each key press.",
        category: "Automation",
        usage: ["/autokey"],
        controlName: "autoKey",
        control: commandControls.autoKey,
        run(context) {
            const { args } = context;
            if (!args.length) applyCommandControl("autoKey", !autoKey, context);
        },
    },
    {
        aliases: ["autothrow", "at"],
        description: "Automatically submit a text answer at the start of each song.",
        category: "Automation",
        usage: ["/autothrow [answer]"],
        examples: [
            ["One Piece", "Submit One Piece every song"],
            ["", "Stop automatic answers"],
        ],
        controlName: "autoThrow",
        control: commandControls.autoThrow,
        run: context => runAutoThrowCommand(context, "text"),
    },
    {
        aliases: ["autothrowtime", "att"],
        description: "Automatically submit a text answer after a delay each song.",
        category: "Automation",
        usage: ["/autothrowtime", "/autothrowtime <seconds | low-high> <answer>"],
        examples: [
            ["5 One Piece", "Submit One Piece after 5 seconds"],
            ["2-4 Naruto", "Wait 2 to 4 seconds before submitting Naruto"],
            ["", "Stop automatic answers"],
        ],
        run: context => runAutoThrowCommand(context, "timedText"),
    },
    {
        aliases: ["autothrowmc", "atmc", "autothrowmultichoice", "autothrowmultiplechoice"],
        description: "Automatically select a multiple-choice answer at the start of each song.",
        category: "Automation",
        usage: ["/autothrowmc [1–4 | random]"],
        examples: [
            ["2", "Select the second answer"],
            ["random", "Pick a random answer"],
            ["", "Stop automatic answers"],
        ],
        run: context => runAutoThrowCommand(context, "choice"),
    },
    {
        aliases: ["autothrowtimemc", "attmc", "autothrowtimemultichoice"],
        description: "Automatically select a multiple-choice answer after a delay each song.",
        category: "Automation",
        usage: ["/autothrowtimemc", "/autothrowtimemc <seconds | low-high> <1–4 | random>"],
        examples: [
            ["3 1", "Pick the first answer after 3 seconds"],
            ["2-4 random", "Wait 2 to 4 seconds and pick at random"],
            ["", "Stop automatic answers"],
        ],
        run: context => runAutoThrowCommand(context, "timedChoice"),
    },
    {
        aliases: ["autocopy", "ac"],
        description: "Automatically copy answer from the specified player on your team.",
        category: "Automation",
        usage: ["/autocopy [teammate]"],
        examples: [["Hibiki", "Copy Hibiki’s answers"]],
        controlName: "autoCopy",
        control: commandControls.autoCopy,
        run(context) {
            const { args, argsLower } = context;
            if (args.length === 0) {
                applyCommandControl("autoCopy", "", context);
            }
            else if (args.length === 1) {
                applyCommandControl("autoCopy", argsLower[0], context);
            }
        },
    },
    {
        aliases: ["automute", "am"],
        description: "Mute after a fixed delay or a random delay within a range. No arguments disable the shared mute automation.",
        category: "Automation",
        usage: ["/automute [seconds | low-high]"],
        examples: [
            ["5", "Mute after 5 seconds"],
            ["2-4", "Mute after a random 2 to 4 seconds"],
            ["", "Disable mute automation"],
        ],
        controlName: "autoMute",
        control: commandControls.autoMute,
        run(context) {
            return handleAutoMuteArgs(context, "mute");
        },
    },
    {
        aliases: ["autounmute", "au"],
        description: "Unmute after a fixed delay or a random delay within a range. No arguments disable the shared mute automation.",
        category: "Automation",
        usage: ["/autounmute [seconds | low-high]"],
        examples: [
            ["4", "Unmute after 4 seconds"],
            ["2-4", "Unmute after a random 2 to 4 seconds"],
            ["", "Disable mute automation"],
        ],
        run(context) {
            return handleAutoMuteArgs(context, "unmute");
        },
    },
    {
        aliases: ["automutetoggle", "amt"],
        description: "Toggle mute at each time in a list of at least two distinct times. No arguments disable the shared mute automation.",
        category: "Automation",
        usage: ["/automutetoggle [time, time, ...]"],
        examples: [
            ["2,4,8", "Toggle mute at 2, 4 and 8 seconds"],
            ["", "Disable mute automation"],
        ],
        run(context) {
            return handleAutoMuteArgs(context, "toggle");
        },
    },
    {
        aliases: ["automuterandom", "amr"],
        description: "Mute for a fixed duration at a random point in the song. No arguments disable the shared mute automation.",
        category: "Automation",
        usage: ["/automuterandom [seconds]"],
        examples: [
            ["5", "Mute for 5 seconds at a random point"],
            ["", "Disable mute automation"],
        ],
        run(context) {
            return handleAutoMuteArgs(context, "randomMute");
        },
    },
    {
        aliases: ["autounmuterandom", "aur"],
        description: "Unmute for a fixed duration at a random point in the song. No arguments disable the shared mute automation.",
        category: "Automation",
        usage: ["/autounmuterandom [seconds]"],
        examples: [
            ["5", "Unmute for 5 seconds at a random point"],
            ["", "Disable mute automation"],
        ],
        run(context) {
            return handleAutoMuteArgs(context, "randomUnmute");
        },
    },
    {
        aliases: ["autohint"],
        description: "Choose which hint to request automatically in hint mode.",
        category: "Automation",
        usage: ["/autohint [name | info | multichoice | tiny | blur | audio | off]"],
        examples: [
            ["info", "Request song information"],
            ["mc", "Request multiple choice"],
            ["off", "Stop requesting hints"],
        ],
        run(context) {
            const { args, argsLower, reply } = context;
            if (!args.length) autoHint = "";
            else if (args.length === 1 && Object.hasOwn(hintAliases, argsLower[0])) autoHint = hintAliases[argsLower[0]];
            else return reply("Options: name, info, multichoice, tiny, blur, audio, off", true);
            reply(autoHint ? `auto hint set to ${hintNames[autoHint]}` : "auto hint disabled", true);
        },
    },
    {
        aliases: ["autoready"],
        description: "Automatically ready up when you join a lobby.",
        category: "Automation",
        usage: ["/autoready"],
        controlName: "autoReady",
        control: commandControls.autoReady,
        run(context) {
            applyCommandControl("autoReady", !autoReady, context);
        },
    },
    {
        aliases: ["autostart", "ast", "astart"],
        description: "As host, start the game when everyone is ready. Set a delay and optionally limit the number of games.",
        category: "Automation",
        usage: ["/autostart [delay in seconds] [games | inf]"],
        examples: [
            ["5 2", "Wait 5 seconds and start the next 2 games"],
            ["5 inf", "Wait 5 seconds before every game"],
        ],
        controlName: "autoStart",
        control: commandControls.autoStart,
        run(context) {
            const { args, reply } = context;
            if (args.length > 2) return reply("Use a delay and an optional whole repeat count or ∞.", true);
            const value = args.length ? parseAutoStartOptions(args[0], args[1]) : { delay: 0, remaining: autoStart.remaining !== 0 ? 0 : null };
            if (!value) return reply("Use a finite nonnegative delay and a whole repeat count, or ∞.", true);
            applyCommandControl("autoStart", value, context);
        },
    },
    {
        aliases: ["autopause", "aps", "apause"],
        description: "Automatically pause the quiz when a player leaves or disconnects if you are host.",
        category: "Automation",
        usage: ["/autopause"],
        controlName: "autoPause",
        control: commandControls.autoPause,
        run(context) {
            applyCommandControl("autoPause", !autoPause, context);
        },
    },
    {
        aliases: ["autohost", "ah"],
        description: "Automatically transfer host to the specified player.",
        category: "Automation",
        usage: ["/autohost [player]"],
        examples: [["Hibiki", "Give Hibiki host automatically"]],
        controlName: "autoHost",
        control: commandControls.autoHost,
        run(context) {
            const { args, argsLower } = context;
            if (args.length === 0) {
                applyCommandControl("autoHost", "", context);
            }
            else if (args.length === 1) {
                applyCommandControl("autoHost", argsLower[0], context);
            }
        },
    },
    {
        aliases: ["autoinvite", "autoinv"],
        description: "Automatically invite a player to your room when they log in (only friends).",
        category: "Automation",
        usage: ["/autoinvite [friend]"],
        examples: [["Hibiki", "Invite Hibiki when they log in"]],
        run(context) {
            const { args, argsLower, reply } = context;
            if (args.length === 0) {
                autoInvite = "";
                reply("auto invite disabled", true);
            }
            else if (args.length === 1) {
                autoInvite = argsLower[0];
                reply(`auto inviting ${autoInvite}`, true);
            }
        },
    },
    {
        aliases: ["autoacceptinvite", "aai", "autoaccept"],
        description: "Automatically accept room invites based on friends, everyone, or your custom list.",
        category: "Automation",
        usage: ["/autoacceptinvite [friends | all | player, ...]"],
        examples: [
            ["friends", "Accept invites from friends"],
            ["Hibiki, Honoka", "Accept only from Hibiki and Honoka"],
        ],
        controlName: "autoAcceptInvite",
        control: commandControls.autoAcceptInvite,
        run(context) {
            const { args, argsLower, optionsText } = context;
            if (args.length === 0) {
                applyCommandControl("autoAcceptInvite", "", context);
            }
            else if (["a", "e", "all", "everyone"].includes(argsLower[0])) {
                applyCommandControl("autoAcceptInvite", "all", context);
            }
            else if (["f", "friend", "friends"].includes(argsLower[0])) {
                applyCommandControl("autoAcceptInvite", "friends", context);
            }
            else {
                applyCommandControl("autoAcceptInvite", optionsText.split(",").map((x) => x.trim()).filter(Boolean), context);
            }
        },
    },
    {
        aliases: ["autojoin"],
        description: "Automatically join a room by ID and optional password.",
        category: "Automation",
        usage: ["/autojoin [room ID] [password]"],
        examples: [
            ["12345", "Automatically join room 12345"],
            ["12345 password", "Use password as the room password"],
        ],
        async run(context) {
            const { args, reply } = context;
            if (args.length === 0) {
                if (autoJoinRoom || isSoloMode() || isQuizOfTheDay()) {
                    autoJoinRoom = false;
                    saveSettings();
                    reply("auto join room disabled", true);
                }
                else if (lobby.inLobby) {
                    const password = hostModal.$passwordInput.val();
                    autoJoinRoom = { id: lobby.gameId, password: password };
                    saveSettings();
                    reply(`auto joining room ${lobby.gameId} ${password}`, true);
                }
                else if (quiz.inQuiz || battleRoyal.inView) {
                    const data = await requestOwnGameInvite();
                    const password = hostModal.$passwordInput.val();
                    autoJoinRoom = { id: data.gameId, password: password };
                    saveSettings();
                    reply(`auto joining room ${data.gameId} ${password}`, true);
                }
                else {
                    autoJoinRoom = false;
                    saveSettings();
                    reply("auto join room disabled", true);
                }
            }
            else {
                const room = parseRoomJoinArgs(context);
                if (!room) return reply("Use a positive room ID followed by an optional password.", true);
                const { id, password } = room;
                autoJoinRoom = { id: id, password: password || "" };
                saveSettings();
                reply(`auto joining room ${id} ${password || ""}`, true);
            }
        },
    },
    {
        aliases: ["autoswitch"],
        description: "Switch to player or spectator automatically. Add true for a temporary switch.",
        category: "Automation",
        usage: ["/autoswitch [player | spectator] [true | false]"],
        examples: [
            ["player", "Switch to player when possible"],
            ["spectator true", "Switch to spectator temporarily"],
            ["", "Disable automatic switching"],
        ],
        run(context) {
            const { args, argsLower, reply } = context;
            if (args.length === 0) {
                autoSwitch.mode = "";
                reply("auto switch disabled", true);
            }
            else {
                if (argsLower[0].startsWith("p")) {
                    autoSwitch.mode = "player";
                }
                else if (argsLower[0].startsWith("s")) {
                    autoSwitch.mode = "spectator";
                }
                else {
                    return reply("Options: player, spectator", true);
                }
                if (argsLower[1]) {
                    if (argsLower[1].startsWith("t")) {
                        autoSwitch.temp = true;
                    }
                    if (argsLower[1].startsWith("f")) {
                        autoSwitch.temp = false;
                    }
                }
                else {
                    autoSwitch.temp = false;
                }
                reply(`auto switching to ${autoSwitch.mode}`, true);
                checkAutoSwitch();
            }
        },
    },
    {
        aliases: ["autovotelobby", "avl", "autolobby"],
        description: "Automatically vote to return to lobby when the host starts a vote.",
        category: "Automation",
        usage: ["/autolobby"],
        controlName: "autoVoteLobby",
        control: commandControls.autoVoteLobby,
        run(context) {
            applyCommandControl("autoVoteLobby", !autoVoteLobby, context);
        },
    },
    {
        aliases: ["autostatus"],
        description: "Automatically set your profile status to the selected state on log in.",
        category: "Automation",
        usage: ["/autostatus [away | do not disturb | offline]"],
        examples: [
            ["away", "Set your status to Away on login"],
            ["", "Return to the default online status"],
        ],
        controlName: "autoStatus",
        control: commandControls.autoStatus,
        run(context) {
            const { args, argsText, reply } = context;
            const status = args.length ? parseSocialStatus(argsText) : "ONLINE";
            if (status) applyCommandControl("autoStatus", autoStatusValues[status], context);
            else reply("Options: away, do not disturb, offline", true);
        },
    },
    {
        aliases: ["autodownloadsong", "ads"],
        description: "Automatically download each song in one or more formats.",
        category: "Automation",
        usage: ["/autodownloadsong [mp3 | video | 480 | 720, ...]"],
        examples: [
            ["mp3", "Download audio only"],
            ["mp3, 720", "Download audio and 720p video"],
            ["", "Stop automatic song downloads"],
        ],
        run(context) {
            const { args, optionsText, reply } = context;
            if (!args.length) {
                if (!autoDownloadSong.length) return reply("Options: mp3, video, 480, 720", true);
                autoDownloadSong = [];
                return reply("auto download song disabled", true);
            }
            const formats = parseOptionList(optionsText);
            if (
                !formats.length
                || formats.some(value => !["720", "480", "mp3", "video"].includes(value))
            ) {
                return reply("Use only mp3, video, 480, or 720, separated by spaces or commas.", true);
            }
            autoDownloadSong = formats;
            reply(`auto downloading ${formats.join(", ")}`, true);
        },
    },
    {
        aliases: ["autodownloadjson", "adj"],
        description: "Save quiz results as JSON after all games or selected modes (solo, ranked, tour).",
        category: "Automation",
        usage: ["/autodownloadjson [on | off]", "/autodownloadjson <mode, ...>"],
        examples: [
            ["on", "Save every game"],
            ["solo, ranked", "Save solo and ranked games"],
            ["off", "Stop saving games"],
        ],
        controlName: "autoDownloadJson",
        run(context) {
            const { args, optionsText, reply } = context;
            const enabled = getOptionByAlias(downloadBooleanAliases, optionsText);
            if (!args.length || enabled !== undefined) {
                return applyCommandControl("autoDownloadJson", enabled ? ["all"] : [], context);
            }
            const modes = parseOptionList(optionsText);
            if (
                !modes.length
                || modes.some(value => !["solo", "ranked", "tour"].includes(value))
            ) {
                return reply("Use on/off or solo, ranked, tour separated by spaces or commas.", true);
            }
            applyCommandControl("autoDownloadJson", modes, context);
        },
    },
    {
        aliases: ["autoshareanswer", "asa", "shareanswer", "autoshare"],
        description: "Toggle automatic answer sharing in chat.",
        category: "Automation",
        run(context) {
            const { reply } = context;
            autoShareAnswer = !autoShareAnswer;
            reply(`auto share answer in chat ${autoShareAnswer ? "enabled" : "disabled"}`, true);

        },
    },
    {
        aliases: ["countdown", "cd"],
        description: "Start a countdown to the next game or cancel the current countdown.",
        category: "Room and quiz",
        usage: ["/countdown [seconds]"],
        examples: [
            ["10", "Start the game in 10 seconds"],
            ["", "Cancel an active countdown"],
        ],
        run(context) {
            const { args, type, reply } = context;
            if (type !== "chat") return;
            if (!args.length) {
                if (countdown === null) reply("Command: /countdown #", true);
                else {
                    stopCountdown();
                    reply("countdown stopped", true);
                }
                return;
            }
            if (args.length !== 1) return reply("Use one nonnegative countdown in seconds.", true);
            if (!lobby.inLobby) return;
            const seconds = parseBoundedInteger(args[0], 0, Math.floor(MAX_COMMAND_DELAY / 1000));
            if (Number.isNaN(seconds)) return reply("invalid number", true);
            if (!lobby.isHost) return reply("countdown failed: not host", true);
            startCountdown(seconds, context);
        },
    },
    {
        aliases: ["ready"],
        description: "Ready/unready in lobby.",
        category: "Room and quiz",
        usage: ["/ready"],
        pickerAvailable: type => type === "chat" && canToggleLobbyReady(),
        run(context) {
            toggleLobbyReady();
        },
    },
    {
        aliases: ["answer"],
        description: "Submit an answer or fill the answer input.",
        category: "Room and quiz",
        usage: ["/answer <answer>"],
        examples: [["One Piece", "Use One Piece as your answer"]],
        run(context) {
            const { args, argsText } = context;
            if (args.length > 0) {
                quiz.answerInput.setNewAnswer(argsText);
            }
        },
    },
    {
        aliases: ["invite", "inv"],
        description: "Invite player to game.",
        category: "Room and quiz",
        usage: ["/invite <player>"],
        examples: [["Hibiki", "Invite Hibiki to the room"]],
        run(context) {
            const { args, optionsText, reply } = context;
            if (args.length === 0) {
                const name = resolvePlayerArgument(context, { dm: true });
                if (name !== undefined) {
                    socket.sendCommand({ type: "social", command: "invite to game", data: { target: name } });
                }
            }
            else {
                const list = parseOptionList(optionsText);
                if (!list.length) return reply("Specify at least one player to invite.", true);
                list.forEach((name, i) => {
                    setTimeout(() => {
                        socket.sendCommand({ type: "social", command: "invite to game", data: { target: resolvePlayerNameCase(name) } });
                    }, i * 200);
                });
            }
        },
    },
    {
        aliases: ["spectate", "spec"],
        description: "Change to spectator.",
        category: "Room and quiz",
        usage: ["/spectate [player]"],
        examples: [
            ["", "Switch to spectator"],
            ["Hibiki", "Move Hibiki to spectators as host"],
        ],
        run(context) {
            if (!lobby.inLobby && !quiz.inQuiz) return;
            if (context.args.length) {
                const name = resolveRoomPlayerArgument(context);
                if (name !== undefined) lobby.changeToSpectator(name);
                return;
            }
            if (quiz.inQuiz) {
                if (!quiz.isSpectator) toggleOneTimeAutoSwitch(context, "spectator");
                return;
            }
            lobby.changeToSpectator(selfName);
        },
    },
    {
        aliases: ["join"],
        description: "Enter a room by ID or switch from spectator to player in the current lobby.",
        category: "Room and quiz",
        usage: ["/join [room ID] [password]"],
        examples: [
            ["", "Become a player in the lobby"],
            ["12345", "Enter room 12345 from the browser"],
            ["12345 quiz", "Use quiz as the room password"],
        ],
        run(context) {
            if (context.args.length) {
                if (inRoom()) return;
                const room = parseRoomJoinArgs(context);
                if (!room) {
                    return context.reply("Use a positive room ID followed by an optional password.", true);
                }
                return roomBrowser.fireSpectateGame(room.id, room.password);
            }
            if (lobby.inLobby) return socket.sendCommand({ type: "lobby", command: "change to player" });
            if (!quiz.inQuiz || !quiz.isSpectator) return;
            if (!quiz.cslActive && quiz.lateJoinButton.$body.is(":visible")) {
                socket.sendCommand({ type: "quiz", command: "late join game" });
            }
            else toggleOneTimeAutoSwitch(context, "player");
        },
    },
    {
        aliases: ["queue"],
        description: "Join/leave queue.",
        category: "Room and quiz",
        usage: ["/queue"],
        run(context) {
            gameChat.joinLeaveQueue();
        },
    },
    {
        aliases: ["host"],
        description: "Promote a player to host. Changing hosts ends an active CSL quiz.",
        category: "Room and quiz",
        usage: ["/host <player>"],
        examples: [["Hibiki", "Make Hibiki the host"]],
        run(context) {
            const name = resolveRoomPlayerArgument(context, { dm: true });
            if (name !== undefined) transferRoomHost(name);
        },
    },
    {
        aliases: ["kick"],
        description: "Kick player.",
        category: "Room and quiz",
        usage: ["/kick <player>"],
        examples: [["Hibiki", "Remove Hibiki from the room"]],
        run(context) {
            const name = resolveRoomPlayerArgument(context);
            if (name === undefined) return;
            if (lobby.inLobby || quiz.inQuiz || battleRoyal.inView) {
                socket.sendCommand({ type: "lobby", command: "kick player", data: { playerName: name } });
            }
            else if (nexus.inCoopLobby || nexus.inNexusGame) {
                socket.sendCommand({ type: "nexus", command: "nexus kick player", data: { name } });
            }
        },
    },
    {
        aliases: ["lobby", "lb", "returntolobby"],
        description: "Start a return-to-lobby vote, or stop the current CSL quiz as host.",
        category: "Room and quiz",
        usage: ["/lobby"],
        run(context) {
            if (!quiz.inQuiz || !quiz.isHost) return;
            if (quiz.cslActive) return quiz.startReturnLobbyVote();
            socket.sendCommand({ type: "quiz", command: "start return lobby vote" });
        },
    },
    {
        aliases: ["volume", "v", "vol"],
        description: "Check or change the playback volume.",
        category: "Playback",
        usage: ["/volume [0–100 | mute | unmute]"],
        examples: [
            ["", "Show current volume"],
            ["50", "Set volume to 50%"],
            ["mute", "Mute audio"],
            ["unmute", "Restore audio"],
        ],
        run(context) {
            const { args, argsLower, reply } = context;
            if (args.length > 1) return reply("Use one volume from 0–100, mute, or unmute.", true);
            if (args.length === 0) {
                reply(formatVolumeStatus());
            }
            else if (["m", "mute"].includes(argsLower[0])) {
                quizVolumeMaster.setMuted(true);
            }
            else if (["u", "unmute"].includes(argsLower[0])) {
                quizVolumeMaster.setMuted(false);
            }
            else {
                const option = parseBoundedNumber(argsLower[0], 0, 100) / 100;
                if (Number.isNaN(option)) return reply("Volume must be a number from 0–100.", true);
                quizVolumeMaster.setVolume(option);
                quizVolumeMaster.setMuted(false);
            }
        },
    },
    {
        aliases: ["quality", "q"],
        description: "Check or change the playback quality.",
        category: "Playback",
        usage: ["/quality [mp3 | 480 | 720]"],
        examples: [
            ["", "Show current quality"],
            ["mp3", "Use audio only"],
            ["720", "Switch to 720p video"],
        ],
        run(context) {
            const { args, argsLower, reply } = context;
            if (!args.length) return reply(qualityController.targetResolution);
            if (!Object.hasOwn(qualityAliases, argsLower[0])) return;
            const resolution = qualityAliases[argsLower[0]];
            qualityController.newResolution(resolution);
            qualityController.resetSelected();
            qualityController[`_$${resolution}`].addClass("selected");
        },
    },
    {
        aliases: ["clear"],
        description: "Clear chat.",
        category: "Chat",
        usage: ["/clear"],
        run(context) {
            const { type, target } = context;
            if (type === "chat" || type === "teamchat") {
                setTimeout(() => { $("#gcMessageContainer li").remove() }, 1);
            }
            else if (type === "nexus") {
                setTimeout(() => { $("#nexusCoopMainContainer .nexusCoopChatMessage").remove() }, 1);
            }
            else if (type === "dm") {
                setTimeout(() => { $(`#chatBox-${target} li`).remove() }, 1);
            }
        },
    },
    {
        aliases: ["cooppaste", "coop"],
        description: "Share your quiz answers in room chat and automatically submit answers shared by others.",
        category: "Automation",
        controlName: "coopPaste",
        run(context) {
            applyCommandControl("coopPaste", !coopPaste, context);
        },
    },
    {
        aliases: ["dropdown", "dd"],
        description: "Show or hide AMQ anime-name dropdowns.",
        category: "Room and quiz",
        usage: ["/dropdown"],
        controlName: "dropdown",
        control: commandControls.dropdown,
        run(context) {
            applyCommandControl("dropdown", !dropdown, context, () => `dropdown ${dropdown ? "enabled" : "disabled"}`);
        },
    },
    {
        aliases: ["dropdownspec", "dds", "dropdownspectate"],
        description: "Enable dropdown while spectating.",
        category: "Room and quiz",
        usage: ["/dropdownspec"],
        run(context) {
            const { reply } = context;
            dropdownInSpec = !dropdownInSpec;
            if (dropdownInSpec) quiz.answerInput.typingInput.$input.removeAttr("disabled");
            saveSettings();
            reply(`dropdown while spectating ${dropdownInSpec ? "enabled" : "disabled"}`, true);
            $("#mcDropdownInSpecCheckbox").prop("checked", dropdownInSpec);
        },
    },
    {
        aliases: ["password", "pw"],
        description: "Show the room password or set it as host.",
        category: "Room and quiz",
        usage: ["/password [new password]"],
        examples: [
            ["", "Show the current room password"],
            ["123", "Set the password to 123 as host"],
        ],
        run(context) {
            if (!context.args.length) return context.reply(`password: ${hostModal.$passwordInput.val()}`);
            if (!lobby.inLobby || !lobby.isHost || lobby.soloMode) {
                return context.local("You must host a multiplayer lobby to change its password.");
            }
            const password = context.argsText.trimEnd();
            const maxLength = hostModal.$passwordInput.prop("maxLength");
            if (/[\r\n]/.test(password) || password.length > maxLength) {
                return context.local(`Use a single-line password of up to ${maxLength} characters.`);
            }
            return changeGameSettings({ privateRoom: true, password });
        },
    },
    {
        aliases: ["roomid", "lobbyid"],
        description: "Show the current room ID.",
        category: "Room and quiz",
        async run(context) {
            const { reply } = context;
            if (lobby.inLobby || quiz.cslActive) reply(lobby.gameId);
            else if (quiz.inQuiz || battleRoyal.inView) reply((await requestOwnGameInvite()).gameId);
        },
    },
    {
        aliases: ["quizid"],
        description: "Show the current quiz ID.",
        category: "Room and quiz",
        run(context) {
            const { reply } = context;
            reply(String(quiz.quizDescription?.quizId));
        },
    },
    {
        aliases: ["theme"],
        description: "In themed quiz, show the description.",
        category: "Room and quiz",
        run(context) {
            const { args, reply } = context;
            if (args.length === 0) {
                const $active = $(".quizOfTheDayScheduleDay.active");
                if ($active.length) {
                    const theme = $active.find(".quizOfTheDayScheduleDayType").text().trim();
                    const description = $active.find(".quizOfTheDayScheduleDayDescription").text().trim();
                    reply(description ? `${theme} - ${description}` : theme);
                }
            }
        },
    },
    {
        aliases: ["teamcode", "tc"],
        description: "Show the current team code.",
        category: "Room and quiz",
        run(context) {
            const { reply } = context;
            if (lobby.inLobby) {
                reply($("#lnTeamCode").text());
            }
            else if (quiz.inQuiz) {
                reply($("#qpTeamCode").text());
            }
        },
    },
    {
        aliases: ["dm", "pm"],
        description: "Send a private message to a player.",
        category: "Chat",
        usage: ["/dm <player> <message>"],
        examples: [["Hibiki Ready?", "Send Hibiki a private message"]],
        run(context) {
            const { args, argsLower } = context;
            if (args.length === 0) {
                socialTab.startChat(selfName);
            }
            else if (args.length === 1) {
                const name = resolvePlayerNameCase(argsLower[0]);
                socialTab.startChat(name);
            }
            else {
                const name = resolvePlayerNameCase(argsLower[0]);
                const text = context.argumentTail(1);
                socialTab.startChat(name);
                socket.sendCommand({ type: "social", command: "chat message", data: { target: name, message: text } });
            }
        },
    },
    {
        aliases: ["status"],
        description: "Show or change your social status.",
        category: "Chat",
        usage: ["/status [online | away | do not disturb | offline]"],
        examples: [
            ["", "Show your current status"],
            ["do not disturb", "Set your status to Do Not Disturb"],
        ],
        run(context) {
            const { args, argsText, reply } = context;
            if (!args.length) return reply(getSocialStatusText());
            const status = parseSocialStatus(argsText);
            if (status) socialTab.socialStatus.changeSocialStatus(socialTab.socialStatus.STATUS_IDS[status]);
            else reply("Options: online, away, do not disturb, offline", true);
        },
    },
    {
        aliases: ["profile", "prof"],
        description: "Show profile window of any player.",
        category: "Chat",
        usage: ["/profile <player>"],
        examples: [["Hibiki", "Open Hibiki’s profile"]],
        run(context) {
            const { args } = context;
            if (args[0]) {
                playerProfileController.loadProfile(args[0], $("#gameChatContainer"), {}, () => { }, false, false);
            }
        },
    },
    {
        aliases: ["friend"],
        description: "Send a friend request.",
        category: "Chat",
        usage: ["/friend <player>"],
        examples: [["Hibiki", "Send Hibiki a friend request"]],
        run(context) {
            const name = resolvePlayerArgument(context, { dm: true });
            if (name !== undefined) socialTab.sendFriendRequest(name);
        },
    },
    {
        aliases: ["unfriend"],
        description: "Remove a friend.",
        category: "Chat",
        usage: ["/unfriend <player>"],
        examples: [["Hibiki", "Remove Hibiki from your friends"]],
        run(context) {
            const name = resolvePlayerArgument(context, { dm: true });
            if (name === undefined) return;
            socket.sendCommand({ type: "social", command: "remove friend", data: { target: name } });
            socialTab.removeFriend(name);
        },
    },
    {
        aliases: ["block"],
        description: "Block a player.",
        category: "Chat",
        usage: ["/block <player>"],
        examples: [["Hibiki", "Block Hibiki"]],
        run(context) {
            const name = resolvePlayerArgument(context);
            if (name !== undefined) socialTab.blockPlayer(name);
        },
    },
    {
        aliases: ["unblock"],
        description: "Unblock a player.",
        category: "Chat",
        usage: ["/unblock <player>"],
        examples: [["Hibiki", "Unblock Hibiki"]],
        run(context) {
            const name = resolvePlayerArgument(context);
            if (name !== undefined) socialTab.unblockPlayer(name);
        },
    },
    {
        aliases: ["blocked"],
        description: "List blocked players.",
        category: "Chat",
        run(context) {
            const { reply } = context;
            reply(socialTab.blockedPlayers.length ? socialTab.blockedPlayers.join(", ") : "(none)");
        },
    },
    {
        aliases: ["rules", "gamemode", "gamemodes"],
        description: "List game modes or look up the rules for one mode.",
        usage: ["/rules [game mode]"],
        examples: [
            ["", "List game modes"],
            ["spy", "Show the Spy rules"],
        ],
        run(context) {
            replyLookup(context, rules);
        },
    },
    {
        aliases: ["script", "scripts"],
        description: "Find an install link for a userscript.",
        usage: ["/script [script name]"],
        examples: [["megacommands", "Find the Mega Commands install link"]],
        run(context) {
            replyLookup(context, scripts);
        },
    },
    {
        aliases: ["info"],
        description: "List external utilities or look up a specific tool.",
        usage: ["/info [utility]"],
        examples: [
            ["", "List available utilities"],
        ],
        run(context) {
            replyLookup(context, info);
        },
    },
    {
        aliases: ["start"],
        description: "Start the game or a Nexus dungeon.",
        category: "Room and quiz",
        run(context) {
            if (lobby.inLobby && lobby.isHost) {
                lobby.fireMainButtonEvent(true);
            }
            else if (nexus.inNexusLobby) {
                socket.sendCommand({
                    type: "nexus",
                    command: "start dungeon lobby",
                    data: nexus.cityController.dungeonSelectionWindow.dungeonSetupTab.settingDescription
                });
            }
        },
    },
    {
        aliases: ["leave"],
        description: "Leave room.",
        category: "Room and quiz",
        usage: ["/leave"],
        run(context) {
            if (!inRoom()) return;
            const view = isQuizOfTheDay() ? "main" : "roomBrowser";
            setTimeout(() => { viewChanger.changeView(view) }, 1);
        },
    },
    {
        aliases: ["rejoin"],
        description: "Leave the current room and rejoin after an optional delay.",
        category: "Room and quiz",
        usage: ["/rejoin [seconds]"],
        examples: [
            ["", "Rejoin immediately"],
            ["5", "Wait 5 seconds before rejoining"],
        ],
        run(context) {
            if (context.args.length > 1) return context.reply("Use one nonnegative rejoin delay.", true);
            const { args, argsLower, reply } = context;
            if (!lobby.inLobby && !quiz.inQuiz && !battleRoyal.inView && !rejoinOperation) return;
            if (args.length === 0) {
                return rejoinRoom(100);
            }
            else if (args.length === 1) {
                const time = parseDelayMs(argsLower[0]);
                if (Number.isNaN(time)) return reply("invalid time", true);
                return rejoinRoom(time);
            }
        },
    },
    {
        aliases: ["logout", "logoff"],
        description: "Log out.",
        usage: ["/logout"],
        run(context) {
            cancelRejoin();
            cancelAutoStart();
            unsafeWindow.onbeforeunload = null;
            setTimeout(() => { options.logout() }, 1);
        },
    },
    {
        aliases: ["relog"],
        description: "Log out, log in, and auto join the room you were in.",
        usage: ["/relog"],
        run(context) {
            return relog();
        },
    },
    {
        aliases: ["alien"],
        description: "Set the number of aliens for Alien mode.",
        category: "Room settings",
        usage: ["/alien <count>"],
        examples: [["2", "Use 2 aliens"]],
        run(context) {
            if (context.args.length !== 1) return context.reply("Use one positive alien count.", true);
            const { argsLower, reply } = context;
            if (!inRoom()) return;
            const alienCount = parseBoundedInteger(argsLower[0]);
            if (Number.isNaN(alienCount) || alienCount < 1) return reply("invalid number", true);
            const players = getPlayerList();
            if (players.length < alienCount) return reply("not enough people");
            const aliens = shuffleArray(players).slice(0, alienCount);
            aliens.forEach((alien, index) => {
                setTimeout(() => {
                    socket.sendCommand({
                        type: "social",
                        command: "chat message",
                        data: { target: alien, message: `Aliens: ${aliens.join(", ")} (turn on your list and disable share entries)` }
                    });
                }, 500 * index);
            });
            setTimeout(() => { reply(`${alienCount} alien${alienCount === 1 ? "" : "s"} chosen`) }, 500 * alienCount);
        },
    },
    {
        aliases: ["background", "bg", "wallpaper"],
        description: "Change the background using an image URL.",
        usage: ["/background [image URL | link]"],
        examples: [
            ["https://example.com/bg.jpg", "Use an image from a URL"],
            ["link", "Show the saved image URL"],
            ["", "Restore the default background"],
        ],
        run(context) {
            const { args, argsLower, argsText, reply } = context;
            if (args.length === 0) {
                backgroundURL = "";
                applyStyles();
                saveSettings();
            }
            else if (argsLower[0] === "link" || argsLower[0] === "url") {
                if (backgroundURL) reply(backgroundURL);
            }
            else if (argsLower[0].startsWith("http")) {
                backgroundURL = argsText;
                applyStyles();
                saveSettings();
            }
        },
    },
    {
        aliases: ["nexus"],
        description: "Set the Nexus city background to automatic, daytime, or nighttime.",
        category: "Nexus",
        usage: ["/nexus <auto | day | night>"],
        examples: [
            ["day", "Use the daytime background"],
            ["auto", "Restore automatic lighting"],
        ],
        pickerAvailable: type => type === "nexus",
        run(context) {
            const { args, argsLower } = context;
            if (args.length === 1) {
                if (argsLower[0] === "auto") {
                    nexus.cityController.NIGHT_START_HOUR = 18;
                    nexus.cityController.NIGHT_END_HOUR = 6;
                }
                else if (argsLower[0] === "day") {
                    nexus.cityController.NIGHT_START_HOUR = 24;
                    nexus.cityController.NIGHT_END_HOUR = 0;
                }
                else if (argsLower[0] === "night") {
                    nexus.cityController.NIGHT_START_HOUR = 0;
                    nexus.cityController.NIGHT_END_HOUR = 0;
                }
            }
        },
    },
    {
        aliases: ["detect"],
        description: "Configure room browser alerts for specific players and invisible friends.",
        usage: ["/detect [player | invisible | disable]"],
        examples: [
            ["Hibiki", "Toggle room alerts for Hibiki"],
            ["invisible", "Watch for invisible friends"],
            ["disable", "Turn detection off"],
        ],
        run(context) {
            const { args, argsLower, reply } = context;
            if (args.length === 0) {
                reply(`invisible: ${playerDetection.invisible}`, true);
                reply(`players: ${playerDetection.players.join(", ")}`, true);
            }
            else if (args.length === 1) {
                if (argsLower[0] === "disable") {
                    playerDetection = { invisible: false, players: [] };
                    saveSettings();
                    reply("detection system disabled", true);
                }
                else if (argsLower[0] === "invisible") {
                    playerDetection.invisible = true;
                    saveSettings();
                    reply("now detecting invisible friends in the room browser", true);
                }
                else {
                    const name = argsLower[0];
                    if (playerDetection.players.includes(name)) {
                        playerDetection.players = playerDetection.players.filter((item) => item !== name);
                        reply(`${name} removed from detection system`, true);
                    }
                    else {
                        playerDetection.players.push(name);
                        reply(`now detecting ${name} in the room browser`, true);
                    }
                    saveSettings();
                }
            }
        },
    },
    {
        aliases: ["onlinefriends"],
        description: "List online friends.",
        category: "Chat",
        async run(context) {
            const status = await fetchFriendPresence();
            context.reply(status.online.join(", "));
        },
    },
    {
        aliases: ["online"],
        description: "Show the online status of a player.",
        category: "Chat",
        usage: ["/online <player>"],
        examples: [["Hibiki", "Check whether Hibiki is online"]],
        async run(context) {
            const { args, argsLower, reply } = context;
            if (args.length !== 1) return;
            const users = await requestOnlineUsers();
            reply(users.some(name => name.toLowerCase() === argsLower[0]) ? "online" : "offline");
        },
    },
    {
        aliases: ["invisible"],
        description: "Show invisible friends.",
        category: "Chat",
        usage: ["/invisible"],
        async run(context) {
            const status = await fetchFriendPresence();
            context.reply(status.invisible.length ? status.invisible.join(", ") : "no invisible friends detected");
        },
    },
    {
        aliases: ["count"],
        description: "Count friends, scripts, currencies, avatars, emotes, languages, or anime list entries.",
        usage: countUsage,
        examples: [
            ["friends", "Count all friends"],
            ["online friends", "Count friends online now"],
            ["scripts", "Count installed scripts"],
        ],
        async run(context) {
            const { args, argsLower, optionsText, reply } = context;
            const first = countOptionMap.get(argsLower[0]);
            const operation = first?.argumentCount ? first : countOptionMap.get(optionsText.replace(/\s+/g, ""));
            if (!operation) return reply(countHelp, true);
            if (
                operation.argumentCount
                && args.length !== operation.argumentCount + 1
            ) {
                return reply(operation.argumentError, true);
            }
            reply(await operation.read(args[1]));
        },
    },
    {
        aliases: ["friendsinroom", "fir"],
        description: "List friends in a lobby, quiz, game, or room.",
        category: "Chat",
        run(context) {
            const { reply } = context;
            if (lobby.inLobby) {
                const list = Object.values(lobby.players).map(p => p._name).filter(p => socialTab.isFriend(p));
                reply(list.length ? list.join(", ") : "(none)");
            }
            else if (quiz.inQuiz) {
                const list = Object.values(quiz.players).map(p => p._name).filter(p => socialTab.isFriend(p));
                reply(list.length ? list.join(", ") : "(none)");
            }
        },
    },
    {
        aliases: ["startvote"],
        description: "Start a vote with a list of options (separate with commas).",
        category: "Chat",
        usage: ["/startvote <option, option, ...>"],
        examples: [["Easy, Medium, Hard", "Start a poll with three options"]],
        run(context) {
            const { args, argsText, type, reply } = context;
            if (type !== "chat" || args.length === 0) return;
            const list = argsText.split(",").map((x) => x.trim()).filter(Boolean);
            if (list.length >= 2) {
                reply("Voting started, to vote type /vote #");
                reply(`to stop vote type ${commandPrefix}stopvote`, true);
                startChatPoll(list, type);
                Object.entries(voteOptions).forEach(([id, label]) => reply(`${id}: ${label}`));
            }
            else {
                reply("need at least 2 options", true);
            }
        },
    },
    {
        aliases: ["stopvote", "endvote"],
        description: "Stop the vote and print results.",
        category: "Chat",
        usage: ["/stopvote"],
        run(context) {
            const { reply } = context;
            if (Object.keys(voteOptions).length === 0) return;
            if (Object.keys(votes).length) {
                const results = {};
                Object.keys(voteOptions).forEach((x) => { results[x] = 0 });
                Object.values(votes).forEach((x) => { results[x] += 1 });
                const max = Math.max(...Object.values(results));
                const mostVotes = Object.keys(voteOptions).filter((x) => results[x] === max).map((x) => voteOptions[x]);
                reply(`Most votes: ${mostVotes.join(", ")} (${max} vote${max === 1 ? "" : "s"})`);
            }
            else {
                reply("no votes");
            }
            resetChatPoll();
        },
    },
    {
        aliases: ["alerts", "alert"],
        description: "Toggle alerts.",
        usage: ["/alerts [on | off]"],
        examples: [
            ["", "Toggle alerts"],
            ["off", "Disable alerts"],
        ],
        run(context) {
            const { args, argsLower, reply, local } = context;
            if (args.length === 0) {
                const rows = Object.entries(alerts).map(([action, value]) => `<tr><td>${action}</td><td class="mcAlertSummaryBool">${value.popout ? "✅" : "-"}</td><td class="mcAlertSummaryBool">${value.chat ? "✅" : "-"}</td><td class="mcAlertSummaryBool">${value.console ? "✅" : "-"}</td></tr>`).join("");
                const table = `<table class="mcAlertSummaryTable"><thead><tr><th>Action</th><th>Popout</th><th>Chat</th><th>Console</th></tr></thead><tbody>${rows}</tbody></table>`;
                local("Mega Commands Alerts:", table);
            }
            else if (["on", "off"].includes(argsLower[0])) {
                const enabled = argsLower[0] === "on";
                for (const value of Object.values(alerts)) {
                    for (const delivery of Object.keys(value)) value[delivery] = enabled;
                }
                saveSettings();
                reply(`all alerts ${enabled ? "enabled" : "disabled"}`, true);
                updateAlertCheckboxes();
            }
        },
    },
    {
        aliases: ["printloot"],
        description: "Show your collected Battle Royale loot in chat after the collection phase.",
        category: "Room and quiz",
        controlName: "printLoot",
        run(context) {
            applyCommandControl("printLoot", !printLoot, context);
        },
    },
    {
        aliases: ["selfdm"],
        description: "Toggle opening your own DM on login.",
        category: "Chat",
        run(context) {
            const { reply } = context;
            selfDM = !selfDM;
            saveSettings();
            reply(`open self dm on log in: ${selfDM ? "enabled" : "disabled"}`, true);
            $("#mcSelfDMCheckbox").prop("checked", selfDM);
        },
    },
    {
        aliases: ["profilebuttons"],
        description: "Toggle all player profile buttons.",
        run(context) {
            const { reply } = context;
            enableAllProfileButtons = !enableAllProfileButtons;
            saveSettings();
            reply(`profile buttons ${enableAllProfileButtons ? "are now clickable" : "have default behavior"}`, true);
            $("#mcProfileButtonsCheckbox").prop("checked", enableAllProfileButtons);
        },
    },
    {
        aliases: ["continuesample"],
        description: "Continue the song from its current position during the replay phase.",
        category: "Playback",
        usage: ["/continuesample"],
        controlName: "continueSample",
        control: commandControls.continueSample,
        run(context) {
            applyCommandControl("continueSample", !continueSample, context);
        },
    },
    {
        aliases: ["loopvideo"],
        description: "Loop the current song indefinitely during quiz.",
        category: "Playback",
        usage: ["/loopvideo"],
        controlName: "loopVideo",
        control: commandControls.loopVideo,
        run(context) {
            applyCommandControl("loopVideo", !loopVideo, context);
        },
    },
    {
        aliases: ["video"],
        description: "Control local video playback, speed, looping, and show video information.",
        category: "Playback",
        usage: videoUsage,
        examples: [
            ["replay 5", "Replay from the 5-second mark"],
            ["speed 1.25", "Play at 1.25× speed"],
            ["loop", "Toggle looping"],
            ["resolution", "Show the video resolution"],
        ],
        run(context) {
            if (!context.args.length) return context.reply(videoHelp, true);
            const operation = videoOptionMap.get(context.argsLower[0]);
            if (!operation) return;
            const player = operation.player || operation.read ? quizVideoController.getCurrentPlayer() : undefined;
            if (operation.read) {
                if (player) context.reply(operation.read(player));
            }
            else return operation.run(context, player);
        },
    },
    {
        aliases: ["hideplayers", "hp"],
        description: "Hide or show lobby and quiz players locally.",
        category: "Room and quiz",
        run(context) {
            const { reply } = context;
            hidePlayers = !hidePlayers;
            if (hidePlayers) {
                if (lobby.inLobby) lobbyHidePlayers();
                else if (quiz.inQuiz) quizHidePlayers();
            }
            else {
                if (lobby.inLobby) lobbyUnhidePlayers();
                else if (quiz.inQuiz) quizUnhidePlayers();
            }
            applyStyles();
            reply(`all players are now ${hidePlayers ? "hidden" : "shown"}`, true);
        },
    },
    {
        aliases: ["localstorage", "ls"],
        description: "List, import or export local storage. The clear option immediately deletes all local storage for AMQ and installed scripts.",
        usage: ["/localstorage [import | export | clear]"],
        examples: [
            ["", "List stored keys in chat"],
            ["export", "Download a copy of local storage"],
        ],
        run(context) {
            const { args, argsLower, reply, local } = context;
            if (args.length === 0) {
                if (gameChat.open) {
                    setTimeout(() => {
                        local(`localStorage: ${Object.keys(localStorage).length} items`, Object.keys(localStorage).join("<br>"));
                    }, 1);
                }
            }
            else if (args.length === 1) {
                if (["import", "upload", "load"].includes(argsLower[0])) {
                    $("#mcLocalStorageImportFile").click();
                }
                else if (["export", "download", "save"].includes(argsLower[0])) {
                    exportLocalStorage();
                }
                else if (["clear", "delete", "remove"].includes(argsLower[0])) {
                    localStorage.clear();
                    reply("all local storage cleared", true);
                }
            }
        },
    },
    {
        aliases: ["persist"],
        description: "Configure which command settings persist between sessions.",
        usage: ["/persist [setting] [true | false]"],
        examples: [
            ["", "List persistence settings"],
            ["autoReady true", "Remember Auto Ready between sessions"],
        ],
        run(context) {
            const { args, argsLower, reply, local } = context;
            if (!args.length) {
                if (gameChat.open) {
                    setTimeout(() => {
                        const entries = Object.entries(commandPersist);
                        const text = entries.map(([key, value]) => `${key}: ${value}`).join("<br>");
                        local(`command persist: ${entries.length} items`, text);
                    }, 1);
                }
                return;
            }
            if (args.length > 2) return;
            const key = persistSettingNames.get(argsLower[0]);
            if (key === undefined) return;
            if (args.length === 1) return reply(String(commandPersist[key]));
            const value = getOptionByAlias(persistBooleanAliases, argsLower[1]);
            if (value === undefined) return reply("Use true/false, on/off, yes/no, or 1/0.", true);
            setCommandPersistence(key, value);
            reply(`${key} persist set to ${value}`);
        },
    },
    {
        aliases: ["commands"],
        description: "Check or change command settings. The clear option removes this script’s saved settings.",
        usage: ["/commands [on | off | link | version | auto | clear]", "/commands prefix [prefix]"],
        examples: [
            ["version", "Show the script version"],
            ["prefix !", "Use ! as your command prefix"],
        ],
        run(context) {
            const { args, argsLower, reply } = context;
            if (args.length === 0) {
                reply("Options: on, off, help, link, version, clear, auto", true);
            }
            else if (argsLower[0] === "on") {
                commands = true;
                reply("Mega Commands enabled", true);
            }
            else if (argsLower[0] === "off") {
                commands = false;
                reply("Mega Commands disabled", true);
            }
            else if (argsLower[0] === "link") {
                reply("https://github.com/kempanator/amq-scripts/raw/main/amqMegaCommands.user.js");
            }
            else if (argsLower[0] === "version") {
                reply(GM_info.script.version);
            }
            else if (argsLower[0] === "clear") {
                localStorage.removeItem("megaCommands");
                reply("mega commands local storage cleared", true);
            }
            else if (argsLower[0] === "auto") {
                getEnabledAutomationSummaries().forEach((item) => reply(item, true));
            }
            else if (argsLower[0] === "prefix") {
                if (argsLower[1] && argsLower[1].length <= 2) {
                    setCommandPrefix(argsLower[1]);
                    reply(`Command prefix set to ${commandPrefix}`, true);
                }
            }
        },
    },
    {
        aliases: ["version"],
        description: "Check this script’s version or look up another installed script.",
        usage: ["/version [script name]"],
        examples: [["", "Show this script’s version"]],
        run(context) {
            const { args, optionsText, reply } = context;
            if (args.length === 0) {
                reply("Mega Commands - " + GM_info.script.version, true);
            }
            else {
                reply(getScriptVersion(optionsText));
            }
        },
    },
    {
        aliases: ["remove"],
        description: "Hide open popovers.",
        usage: ["/remove popovers"],
        run(context) {
            const { args, argsLower } = context;
            if (args.length === 1) {
                if (argsLower[0].startsWith("pop")) {
                    $(".popover").hide();
                }
            }
        },
    },
    {
        aliases: ["color", "colour"],
        description: "Show a saved chat name color.",
        category: "Chat",
        usage: ["/color <self | friend | blocked>"],
        examples: [["friend", "Show the saved color for friends"]],
        run(context) {
            const { argsLower, reply } = context;
            if (!Object.hasOwn(chatColorKeys, argsLower[0])) return;
            const key = chatColorKeys[argsLower[0]];
            const savedSettings = readStorageObject("highlightFriendsSettings");
            const color = savedSettings[key];
            if (typeof color === "string") reply(color);
        },
    },
    {
        aliases: ["genreid"],
        description: "Look up a genre name by ID.",
        usage: ["/genreid <genre ID>"],
        examples: [["1", "Find the genre with ID 1"]],
        run(context) {
            const matches = resolveNameOrIdList(context, idTranslator.genreNames);
            if (matches) context.reply(matches.map(result => `${result.name}: ${result.id}`).join(", "));
        },
    },
    {
        aliases: ["tagid"],
        description: "Look up a tag name by ID.",
        usage: ["/tagid <tag ID>"],
        examples: [["1", "Find the tag with ID 1"]],
        run(context) {
            const matches = resolveNameOrIdList(context, idTranslator.tagNames);
            if (matches) context.reply(matches.map(result => `${result.name}: ${result.id}`).join(", "));
        },
    },
    {
        aliases: ["artistid"],
        description: "Look up an artist by ID.",
        usage: ["/artistid <artist ID>"],
        examples: [["1", "Find the artist with ID 1"]],
        run(context) {
            return replyWithArtistOrGroupName(context, "artist");
        },
    },
    {
        aliases: ["groupid"],
        description: "Look up an artist group by ID.",
        usage: ["/groupid <group ID>"],
        examples: [["1", "Find the group with ID 1"]],
        run(context) {
            return replyWithArtistOrGroupName(context, "group");
        },
    },
    {
        aliases: ["animeinfo"],
        description: "Log extended anime information for an ANN anime ID to the console.",
        usage: ["/animeinfo <ANN anime ID>"],
        examples: [["13", "Log anime details to the console"]],
        async run(context) {
            if (context.args.length !== 1) return context.reply("Use one positive ANN anime ID.", true);
            const { args } = context;
            const id = parseBoundedInteger(args[0], 1);
            if (Number.isNaN(id)) return context.reply("invalid number", true);
            console.log(await requestSocketResponse("get anime extended info", {
                type: "library", command: "get anime extended info", data: { annId: id },
            }));
        },
    },
    {
        aliases: ["songinfo", "annsongid"],
        description: "Log extended song information for an ANN song ID to the console.",
        usage: ["/songinfo <ANN song ID>"],
        examples: [["42", "Log song details to the console"]],
        async run(context) {
            if (context.args.length !== 1) return context.reply("Use one positive ANN song ID.", true);
            const { args } = context;
            const id = parseBoundedInteger(args[0], 1);
            if (Number.isNaN(id)) return context.reply("invalid number", true);
            console.log(await requestSocketResponse("get song extended info", {
                type: "library", command: "get song extended info", data: { annSongId: id, includeFileNames: true },
            }));
        },
    },
    {
        aliases: ["animelist", "list"],
        description: "Use a for AniList, m for MyAnimeList, k for Kitsu or o for AnimeOshi. Optionally filter by watch status.",
        category: "Anime lists",
        usage: animeListUsage,
        examples: [
            ["a Hibiki wc", "Use Hibiki’s watching and completed AniList entries"],
            ["m Hibiki all", "Include all MyAnimeList statuses"],
            ["status", "Show list settings"],
            ["off", "Disable the list"],
        ],
        async run(context) {
            const { args, argsLower, reply } = context;
            if (!args.length) return reply(animeListHelp, true);
            const action = getOptionByAlias(animeListActionAliases, argsLower[0]);
            if (action !== undefined) {
                if (args.length !== 1) return reply(animeListHelp, true);
                if (action === "status") {
                    for (const provider of Object.values(animeListProviders)) {
                        const username = $(provider.selector).val();
                        if (username) return reply(`[${provider.label}] ${username} ${getAnimeListStatusFlags()}`);
                    }
                    return reply("[no list]");
                }
                await removeAllLists();
                return reply("all lists cleared", true);
            }
            const update = parseAnimeListArgs(context);
            if (!update) return;
            await updateAnimeList(update.key, update.username, update.states);
            reply(`${animeListProviders[update.key].label} set to ${update.username}`, true);
        },
    },
    {
        aliases: ["animestatuscheckbox", "asc", "animestatus"],
        description: "Choose watching (w), completed (c), on hold (h), dropped (d) or planning (p). Combine letters to include multiple statuses.",
        category: "Anime lists",
        usage: ["/animestatuscheckbox [wchdp | all | none]"],
        examples: [
            ["wc", "Include watching and completed"],
            ["all", "Include every status"],
            ["", "Show selected statuses"],
        ],
        run(context) {
            const { args, argsLower, reply } = context;
            if (!args.length) {
                const statuses = [
                    ["W", options.$INCLUDE_WATCHING_CHECKBOX], ["C", options.$INCLUDE_COMPLETED_CHECKBOX],
                    ["H", options.$INCLUDE_ON_HOLD_CHECKBOX], ["D", options.$INCLUDE_DROPPED_CHECKBOX],
                    ["P", options.$INCLUDE_PLANNING_CHECKBOX],
                ];
                reply(statuses.filter(([, checkbox]) => checkbox.prop("checked")).map(([letter]) => letter).join("") || "none");
            }
            else setAnimeListStatuses(argsLower[0]);
        },
    },
    {
        aliases: ["dailyquest", "dq", "daily", "dailies", "dailyquests"],
        hiddenFromCommandLists: true,
        description: "Configure settings and auto throw for daily quests.",
        async run(context) {
            const quest = selectDailyQuest(context);
            if (!quest || await quest.apply() === false) return;
            questAutoThrow(context, quest.anime);
        },
    },
    {
        aliases: ["dqg"],
        hiddenFromCommandLists: true,
        description: "Find an anime matching daily quest genres.",
        run(context) {
            const { args, optionsText, reply, local } = context;
            if (args.length === 0) {
                reply("Usage: find anime in dqMap by genre", true);
            }
            else {
                const matches = resolveNameOrIdList(context, idTranslator.genreNames);
                if (!matches) return;
                const genreList = matches.map(result => ({ genre: result.name, id: result.id }));
                let foundAnime = [];
                if (genreList.length) {
                    for (const anime of Object.keys(dqMap)) {
                        if (genreList.every((x) => dqMap[anime].genre.includes(x.id))) {
                            foundAnime.push(anime);
                        }
                    }
                    if (foundAnime.length) {
                        local(`Found ${foundAnime.length} anime for ${genreList.map((x) => x.genre).join(", ")}:`, foundAnime.join("<br>"));
                    }
                    else {
                        reply("no anime found for those genres", true);
                    }
                }
            }
        },
    },
    {
        aliases: ["dqa"],
        hiddenFromCommandLists: true,
        description: "Configure settings and auto throw for a specific anime.",
        async run(context) {
            const { args, optionsText, reply } = context;
            if (args.length === 0) {
                reply("Usage: change settings to an anime in dqMap", true);
            }
            else {
                const input = optionsText.toLowerCase();
                let foundAnime = [];
                for (const anime of Object.keys(dqMap)) {
                    const lower = anime.toLowerCase();
                    if (lower === input) {
                        foundAnime = [anime];
                        break;
                    }
                    else if (lower.includes(input)) {
                        foundAnime.push(anime);
                    }
                }
                if (foundAnime.length === 1) {
                    const anime = foundAnime[0];
                    if (await matchSettingsToAnime(anime) === false) return;
                    questAutoThrow(context, anime);
                }
                else if (foundAnime.length > 1) {
                    reply("too many results", true);
                }
                else {
                    reply("no anime found for that name", true);
                }
            }
        },
    },
    {
        aliases: ["defaultsettings", "ds", "sd"],
        description: "Reset to default settings.",
        category: "Room settings",
        usage: ["/ds"],
        run(context) {
            const settings = createDefaultGameSettingsPatch();
            return changeGameSettings(settings);
        },
    },
    {
        aliases: ["settings"],
        description: "Reset game settings or match them to an anime using its AniList ID.",
        category: "Room settings",
        usage: ["/settings <default | AniList ID>"],
        examples: [
            ["default", "Restore default game settings"],
            ["21", "Match settings to AniList entry 21"],
        ],
        async run(context) {
            if (context.args.length > 1) {
                return context.reply("Use /settings default or /settings [positive AniList ID].", true);
            }
            const { args, argsLower, reply } = context;
            if (!args.length) {
                reply("Options: /settings default or /settings [positive AniList ID]", true);
                return;
            }
            if (argsLower[0] === "default") {
                const settings = createDefaultGameSettingsPatch();
                return changeGameSettings(settings);
            }

            const animeId = parseBoundedInteger(args[0], 1);
            if (Number.isNaN(animeId)) return reply("invalid anilist id", true);
            const gameId = lobby.gameId;
            const anime = await getAnimeFromAnilistId(animeId);
            if (lobby.gameId !== gameId) return false;
            if (!anime) return reply("invalid anilist id", true);
            const genreIdsByName = {};
            for (const [genreId, genreName] of Object.entries(idTranslator.genreNames)) {
                genreIdsByName[genreName] = Number(genreId);
            }
            const seasonIndexes = { WINTER: 0, SPRING: 1, SUMMER: 2, FALL: 3 };
            return changeGameSettings(settings => {
                settings.songSelection.standardValue = 1;
                settings.songSelection.advancedValue = { random: settings.numberOfSongs, unwatched: 0, watched: 0 };
                settings.songType.advancedValue = { openings: 0, endings: 0, inserts: 0, random: 20 };
                settings.songType.standardValue = { openings: true, endings: true, inserts: true };
                settings.vintage.advancedValueList = [];
                settings.vintage.standardValue.years = [anime.seasonYear, anime.seasonYear];
                settings.vintage.standardValue.seasons = [seasonIndexes[anime.season], seasonIndexes[anime.season]];
                settings.genre = anime.genres.map(genreName => ({ id: genreIdsByName[genreName], state: 1 }));
                //settings.tags = anime.tags.map(tag => ({ id: String(tag.id), state: 1 }));
                return {
                    songSelection: settings.songSelection,
                    songType: settings.songType,
                    vintage: settings.vintage,
                    genre: settings.genre,
                };
            });
        },
    },
    {
        aliases: ["anilist"],
        description: "Find an anime title by its AniList ID.",
        usage: ["/anilist <AniList ID>"],
        examples: [["21", "Look up anime 21 on AniList"]],
        async run(context) {
            if (context.args.length !== 1) return context.reply("Use one positive AniList ID.", true);
            const { args, reply } = context;
            const id = parseBoundedInteger(args[0], 1);
            if (Number.isNaN(id)) return reply("invalid anilist id", true);
            const data = await getAnimeFromAnilistId(id);
            if (!data) return reply("invalid anilist id", true);
            reply(getPreferredAnimeTitle(data.title));
        },
    },
    {
        aliases: ["malclientid", "malapikey"],
        description: "Check or set the MyAnimeList API client ID.",
        category: "Anime lists",
        usage: ["/malclientid [client ID]"],
        examples: [["", "Check the configured client ID"]],
        run(context) {
            const { args, argsText, reply } = context;
            if (args.length === 0) {
                reply(malClientId || "mal client id is not set", true);
            }
            else if (args.length === 1) {
                malClientId = argsText;
                saveSettings();
                reply("mal client id set", true);
            }
        },
    },
    {
        aliases: ["lookup"],
        hiddenFromCommandLists: true,
        description: "Search anime titles using an underscore for each missing character.",
        usage: ["/lookup <pattern>"],
        examples: [["n_r_to", "Match anime names with missing letters"]],
        run(context) {
            const { args, optionsText, reply } = context;
            if (args.length === 0) return;
            const { lowerNames } = getAnimeAutocompleteIndex();
            if (!lowerNames.length) return reply("missing autocomplete", true);
            const query = optionsText;
            if (!query.includes("_")) return;
            const re = createLookupPattern(query);
            const results = lowerNames.filter((anime) => re.test(anime));
            if (results.length === 0) {
                reply("no results");
            }
            else if (results.length === 1) {
                reply(results[0]);
                console.log(`Query: ${query} | 1 Result\n${results[0]}`);
            }
            else {
                reply(results.length + " results (see console)");
                console.log(`Query: ${query} | ${results.length} Results\n${results.join("\n")}`);
            }
        },
    },
    {
        aliases: ["sourcenode", "sn"],
        hiddenFromCommandLists: true,
        description: "Inspect, start, or stop the Web Audio source node.",
        run(context) {
            const { args, argsLower, reply } = context;
            if (args.length === 0) {
                reply(`source node ${sourceNode ? "exists" : "does not exist"}`);
            }
            else if (args.length === 1) {
                if (argsLower[0] === "start") {
                    playCustomAudio();
                    if (!sourceNode) reply("no prepared audio for this song", true);
                }
                else if (argsLower[0] === "stop") {
                    stopCustomAudio();
                }
            }
        },
    },
    {
        aliases: ["reverse", "reverseaudio"],
        description: "Reverse audio playback.",
        category: "Playback",
        usage: ["/reverse"],
        run(context) {
            const { reply } = context;
            acReverse = !acReverse;
            reply(`reverse audio ${acReverse ? "enabled" : "disabled"}`, true);
        },
    },
    {
        aliases: ["pitch"],
        description: "Change the audio pitch with a positive multiplier.",
        category: "Playback",
        usage: ["/pitch [multiplier]"],
        examples: [
            ["1.2", "Raise the pitch"],
            ["0.8", "Lower the pitch"],
            ["", "Reset pitch"],
        ],
        run(context) {
            if (context.args.length > 1) {
                return context.reply("Use one positive pitch multiplier, or no argument to disable.", true);
            }
            const { args, argsLower, reply } = context;
            if (args.length === 0) {
                acPlaybackRate = null;
                reply("pitch shift disabled", true);
            }
            else if (args.length === 1) {
                const option = parseBoundedNumber(argsLower[0]);
                if (
                    !Number.isFinite(Math.fround(option))
                    || Math.fround(option) <= 0
                ) {
                    return reply("Use a finite positive pitch multiplier.", true);
                }
                acPlaybackRate = option;
                reply(`pitch shift set to ${option}`, true);
            }
        },
    }
];
const commandRouter = new Map(commandRegistry.flatMap(entry => entry.aliases.map(alias => [alias, entry])));

const voteCommand = {
    aliases: ["vote"],
    description: "Cast a vote in the active chat poll using the option number or its unique label.",
    usage: ["/vote <number or label>"],
    examples: [
        ["2", "Vote for the second option"],
        ["Hard", "Vote by unique label"],
    ],
    category: "Chat",
    prefix: "/",
};

// Restore preferences and create runtime state before startup
function initializeState() {
    storedSettingSchema = createStoredSettingSchema();
    saveData = loadSettings();
    autoAcceptInvite = cloneInitialSetting("autoAcceptInvite");
    autoCopy = cloneInitialSetting("autoCopy");
    autoDownloadSong = cloneInitialSetting("autoDownloadSong");
    autoDownloadJson = cloneInitialSetting("autoDownloadJson");
    autoHint = cloneInitialSetting("autoHint");
    autoHost = cloneInitialSetting("autoHost");
    autoInvite = cloneInitialSetting("autoInvite");
    autoJoinRoom = cloneInitialSetting("autoJoinRoom");
    autoKey = cloneInitialSetting("autoKey");
    autoMute = cloneInitialSetting("autoMute");
    autoPause = cloneInitialSetting("autoPause");
    autoReady = cloneInitialSetting("autoReady");
    autoShareAnswer = cloneInitialSetting("autoShareAnswer");
    autoStart = createAutoStartState(cloneInitialSetting("autoStart"));
    autoStatus = cloneInitialSetting("autoStatus");
    autoSwitch = cloneInitialSetting("autoSwitch");
    autoThrow = cloneInitialSetting("autoThrow");
    autoVoteLobby = cloneInitialSetting("autoVoteLobby");
    autoVoteSkip = cloneInitialSetting("autoVoteSkip");
    backgroundURL = cloneInitialSetting("backgroundURL");
    commandPrefix = cloneInitialSetting("commandPrefix");
    commandPickerEnabled = cloneInitialSetting("commandPickerEnabled");
    commands = cloneInitialSetting("commands");
    continueSample = cloneInitialSetting("continueSample");
    coopPaste = cloneInitialSetting("coopPaste");
    dropdown = cloneInitialSetting("dropdown");
    dropdownInSpec = cloneInitialSetting("dropdownInSpec");
    enableAllProfileButtons = cloneInitialSetting("enableAllProfileButtons");
    hidePlayers = cloneInitialSetting("hidePlayers");
    lastUsedVersion = cloneInitialSetting("lastUsedVersion");
    loopVideo = cloneInitialSetting("loopVideo");
    malClientId = cloneInitialSetting("malClientId");
    muteReplay = cloneInitialSetting("muteReplay");
    muteSubmit = cloneInitialSetting("muteSubmit");
    noAfkKick = cloneInitialSetting("noAfkKick");
    animatedAvatars = cloneInitialSetting("animatedAvatars");
    playerDetection = cloneInitialSetting("playerDetection");
    printLoot = cloneInitialSetting("printLoot");
    reorder = cloneInitialSetting("reorder");
    selfDM = cloneInitialSetting("selfDM");
    videoBlur = cloneInitialSetting("videoBlur");
    videoCrop = cloneInitialSetting("videoCrop");
    videoScale = cloneInitialSetting("videoScale");
    videoSpeed = cloneInitialSetting("videoSpeed");
    alerts = cloneInitialSetting("alerts");
    commandPersist = cloneInitialSetting("commandPersist");
    persistSettingNames = new Map(Object.keys(commandPersist).map(name => [name.toLowerCase(), name]));
    hotkeyController = new HotkeyController({
        actions: hotkeyActions,
        savedBindings: cloneInitialSetting("hotKeys"),
        onChange: () => {
            saveSettings();
            updateSharedHotkeys();
        }
    });
    incomingDMRegistry = createIncomingDMRegistry();
    incomingDMRouter = new Map(incomingDMRegistry.flatMap(entry => entry.aliases.map(alias => [alias, entry])));
    forceAllRegistry = createForceAllRegistry();
    forceAllRouter = new Map(forceAllRegistry.flatMap(entry => entry.aliases.map(alias => [alias, entry])));
    activeCommandViews = new Map();
    reorderEditors = createReorderEditors();
    reorderDrag = null;
    reorderRefreshTimer = null;
    reorderRefreshPending = false;
}

// === Startup and game event binding ===

// Confirm the translated already-online prompt once when relog requests automatic login
function confirmRelogLogin() {
    const savedSettings = readStorageObject("megaCommands");
    const loginState = savedSettings.autoJoinRoom;
    if (!isStoredRecord(loginState) || loginState.autoLogIn !== true) return;

    localizationHandler.addOnSetupDoneCallback(() => {
        const observer = new MutationObserver(confirmLogin);
        function confirmLogin() {
            if (!Swal.isVisible()) return;
            const title = localizationHandler.translate("login_page.popout_messages.already_online.title");
            if (Swal.getTitle().textContent !== title) return;
            observer.disconnect();
            Swal.clickConfirm();
        }
        observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["class", "style"] });
        confirmLogin();
    });
}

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

// Initialize features and UI before performing startup room navigation
function setup() {
    setupQuizBarSizing();
    setupAudioControls();
    applySettingsChanges();
    applyStartupPreferences();
    bindVideoEndEvents();
    setupHotkeys();
    installRoomActionHooks();
    refreshHighlightColors();
    bindGameListeners();
    bindQuizUiEvents();
    observeProfileButtons();
    createCommandWindow();
    setupCommandPicker();
    window.addEventListener("amq:highlight-friends-changed", refreshHighlightColors);
    registerScriptInfo();
    joinStartupRoom();
}

// Define stored-setting defaults and decoders
function createStoredSettingSchema() {
    return {
        autoAcceptInvite: {
            default: "",
            decode: decodeSavedAutoAcceptInvite,
        },
        autoCopy: {
            default: "",
            decode: decodeSavedString,
        },
        autoDownloadSong: {
            default: [],
            decode: value => decodeSavedOptions(value, ["mp3", "video", "720", "480"]),
        },
        autoDownloadJson: {
            default: [],
            decode: value => decodeSavedOptions(value, ["all", "solo", "ranked", "tour"]),
        },
        autoHint: {
            default: "",
            decode: value => value === "" ? value : decodeSavedNumber(value, 1, 6, { integer: true }),
        },
        autoHost: {
            default: "",
            decode: decodeSavedString,
        },
        autoInvite: {
            default: "",
            decode: decodeSavedString,
        },
        autoJoinRoom: {
            default: false,
            decode: decodeSavedAutoJoinRoom,
        },
        autoKey: {
            default: false,
            decode: decodeSavedBoolean,
        },
        autoMute: {
            default: { mute: [], unmute: [], toggle: [], randomMute: null, randomUnmute: null },
            decode: decodeSavedAutoMute,
        },
        autoPause: {
            default: false,
            decode: decodeSavedBoolean,
        },
        autoReady: {
            default: false,
            decode: decodeSavedBoolean,
        },
        autoShareAnswer: {
            default: false,
            decode: decodeSavedBoolean,
        },
        autoStart: {
            default: { delay: 0, remaining: 0 },
            decode: decodeSavedAutoStart,
        },
        autoStatus: {
            default: "",
            decode: value => decodeSavedChoice(value, ["", "away", "do not disturb", "offline", "invisible"]),
        },
        autoSwitch: {
            default: { mode: "", temp: false },
            decode: decodeSavedAutoSwitch,
        },
        autoThrow: {
            default: { time: [], text: null, multichoice: null },
            decode: decodeSavedAutoThrow,
        },
        autoVoteLobby: {
            default: false,
            decode: decodeSavedBoolean,
        },
        autoVoteSkip: {
            default: [],
            decode: decodeSavedAutoVoteSkip,
        },
        backgroundURL: {
            default: "",
            decode: decodeSavedString,
        },
        commandPrefix: {
            default: "/",
            decode: value => validCommandPrefix(value) ? value : undefined,
        },
        commandPickerEnabled: {
            default: true,
            decode: decodeSavedBoolean,
        },
        commands: {
            default: true,
            decode: decodeSavedBoolean,
        },
        continueSample: {
            default: false,
            decode: decodeSavedBoolean,
        },
        coopPaste: {
            default: false,
            decode: decodeSavedBoolean,
        },
        dropdown: {
            default: true,
            decode: decodeSavedBoolean,
        },
        dropdownInSpec: {
            default: false,
            decode: decodeSavedBoolean,
        },
        enableAllProfileButtons: {
            default: false,
            decode: decodeSavedBoolean,
        },
        hidePlayers: {
            default: false,
            decode: decodeSavedBoolean,
        },
        lastUsedVersion: {
            default: null,
            decode: value => value === null ? null : decodeSavedString(value),
        },
        loopVideo: {
            default: false,
            decode: decodeSavedBoolean,
        },
        malClientId: {
            default: "",
            decode: decodeSavedString,
        },
        muteReplay: {
            default: false,
            decode: decodeSavedBoolean,
        },
        muteSubmit: {
            default: false,
            decode: decodeSavedBoolean,
        },
        noAfkKick: {
            default: false,
            decode: decodeSavedBoolean,
        },
        playerDetection: {
            default: { invisible: false, players: [] },
            decode: decodeSavedPlayerDetection,
        },
        animatedAvatars: {
            default: true,
            decode: decodeSavedBoolean,
        },
        printLoot: {
            default: false,
            decode: decodeSavedBoolean,
        },
        reorder: {
            default: { quizBar: false, quizBarList: [], gearMenu: false, gearMenuList: [] },
            decode: decodeSavedReorder,
        },
        selfDM: {
            default: false,
            decode: decodeSavedBoolean,
        },
        videoBlur: {
            default: null,
            decode: value => value === null ? null : decodeSavedNumber(value, 0, Number.MAX_SAFE_INTEGER, { integer: true }),
        },
        videoCrop: {
            default: null,
            decode: value => value === null ? null : decodeSavedNumber(value, 0, 100, { exclusiveMin: true }),
        },
        videoScale: {
            default: null,
            decode: value => value === null ? null : decodeSavedNumber(value, 0, 10, { exclusiveMin: true, exclusiveMax: true }),
        },
        videoSpeed: {
            default: [],
            decode: decodeSavedVideoSpeed,
        },
        alerts: {
            default: {
                hiddenPlayers: { popout: false, chat: false, console: false },
                nameChange: { popout: false, chat: false, console: false },
                onlineFriends: { popout: false, chat: false, console: false },
                offlineFriends: { popout: false, chat: false, console: false },
                serverStatus: { popout: false, chat: false, console: false },
                donation: { popout: false, chat: false, console: false },
                rankedStarting: { popout: false, chat: false, console: false },
                quizStart: { popout: false, chat: false, console: false },
                quizEnd: { popout: false, chat: false, console: false },
                chat: { popout: false, chat: false, console: false },
                dm: { popout: false, chat: false, console: false },
                newVersion: { popout: false, chat: false, console: false },
            },
            decode: decodeSavedAlerts,
        },
        commandPersist: {
            default: {
                autoAcceptInvite: true,
                autoCopy: false,
                autoDownloadSong: false,
                autoDownloadJson: true,
                autoHint: false,
                autoHost: false,
                autoInvite: false,
                autoKey: true,
                autoMute: false,
                autoPause: true,
                autoReady: true,
                autoShareAnswer: false,
                autoStart: false,
                autoStatus: true,
                autoSwitch: false,
                autoThrow: false,
                autoVoteLobby: true,
                autoVoteSkip: false,
                continueSample: true,
                coopPaste: false,
                dropdown: true,
                dropdownInSpec: true,
                loopVideo: true,
                muteReplay: true,
                muteSubmit: true,
                noAfkKick: true,
                animatedAvatars: true,
                videoBlur: false,
                videoCrop: false,
                videoScale: false,
                videoSpeed: false
            },
            decode: decodeSavedBooleanMap,
        },
        hotKeys: {
            default: HotkeyController.getDefaults(hotkeyActions),
            decode: HotkeyController.normalizeBindings,
        },
    };
}

// Define incoming direct-message commands
function createIncomingDMRegistry() {
    return [
        {
            aliases: ["forceready", "fr"],
            description: "Toggle ready in the current lobby.",
            friendOnly: true,
            run(context) {
                toggleLobbyReady();
            },
        },
        {
            aliases: ["forceinvite", "fi"],
            description: "Invite the sender to the current room.",
            friendOnly: true,
            run(context) {
                if (inRoom()) {
                    socket.sendCommand({ type: "social", command: "invite to game", data: { target: context.sender } });
                }
            },
        },
        {
            aliases: ["forcepassword", "fpw", "fp"],
            description: "Send the current room password.",
            friendOnly: true,
            run(context) {
                if (inRoom()) context.reply(`password: ${hostModal.$passwordInput.val()}`);
            },
        },
        {
            aliases: ["forceteamcode", "ftc"],
            description: "Send the current Themed team code.",
            friendOnly: true,
            run(context) {
                if (lobby.inLobby && lobby.settings.gameMode === "Themed") context.reply($("#lnTeamCode").text());
                else if (quiz.inQuiz && quiz.gameMode === "Themed") context.reply($("#qpTeamCode").text());
            },
        },
        {
            aliases: ["forcehost", "fh"],
            description: "Transfer host to the sender or a named room member.",
            friendOnly: true,
            run(context) {
                const { args, sender } = context;
                if (args.length > 1) return;
                if (lobby.inLobby) {
                    if (!lobby.isHost) return;
                }
                else if (!nexus.inCoopLobby || nexusCoopChat.hostName !== selfName) return;
                const members = lobby.inLobby ? getEveryoneInRoom() : Object.keys(nexusCoopChat.playerMap);
                const target = (args[0] || sender).toLowerCase();
                const name = members.find(member => member.toLowerCase() === target);
                if (name) transferRoomHost(name);
            },
        },
        {
            aliases: ["forceautolist"],
            description: "List enabled automatic functions.",
            friendOnly: true,
            run(context) {
                return replyInSequence(context, getEnabledAutomationSummaries());
            },
        },
        {
            aliases: ["forceversion", "fver", "fv"],
            description: "Show this script's version or look up another installed script.",
            run(context) {
                context.reply(getRequestedVersion(context));
            },
        },
        {
            aliases: ["forcecountscripts", "fcs"],
            description: "Count installed scripts.",
            run(context) {
                context.reply($("#installedListContainer h4").length);
            },
        },
        {
            aliases: ["forceautocomplete", "fac"],
            description: "Show the number of anime names in the loaded autocomplete list.",
            run(context) {
                context.reply(`${autoCompleteController.list.length} anime`);
            },
        },
        {
            aliases: ["forcestatus", "fs"],
            description: "Show the current social status.",
            run(context) {
                context.reply(getSocialStatusText(true));
            },
        },
        {
            aliases: ["forcevolume", "forcevol", "fvol"],
            description: "Show the current volume.",
            run(context) {
                context.reply(formatVolumeStatus());
            },
        },
        {
            aliases: ["whereis"],
            description: "Find a player in the room browser's current room list.",
            run(context) {
                if (context.args.length !== 1) return;
                const room = Object.values(roomBrowser.activeRooms).find(room =>
                    room.getPlayersInGame().some(name => name.toLowerCase() === context.argsLower[0]));
                return replyWithRoomDetails(context, room);
            },
        },
        {
            aliases: ["room"],
            description: "Look up a room in the room browser's current room list.",
            run(context) {
                if (context.args.length !== 1) return;
                const id = context.args[0];
                const room = Object.hasOwn(roomBrowser.activeRooms, id) ? roomBrowser.activeRooms[id] : undefined;
                return replyWithRoomDetails(context, room);
            },
        },
    ];
}

// Define commands available through force-all requests
function createForceAllRegistry() {
    return [
        {
            aliases: ["ver", "version"],
            description: "Show this script's version or look up another installed script.",
            acceptsArguments: true,
            run(context) {
                context.reply(getRequestedVersion(context));
            },
        },
        {
            aliases: ["countscripts", "count scripts"],
            description: "Count installed scripts.",
            run(context) {
                context.reply($("#installedListContainer h4").length);
            },
        },
        {
            aliases: ["autocomplete"],
            description: "Show the number of anime names in the loaded autocomplete list.",
            run(context) {
                context.reply(`${autoCompleteController.list.length} anime`);
            },
        },
        {
            aliases: ["roll"],
            description: "Roll from one to a positive integer, or between two ordered integers.",
            acceptsArguments: true,
            run(context) {
                const bounds = parseRollBounds(context.args);
                if (!bounds) return;
                const result = randomIntInc(...bounds);
                context.reply(context.args.length === 1 ? result : `rolls ${result}`);
            },
        },
        {
            aliases: ["status"],
            description: "Show the current social status.",
            run(context) {
                context.reply(getSocialStatusText());
            },
        },
        {
            aliases: ["volume"],
            description: "Show the current volume.",
            run(context) {
                context.reply(formatVolumeStatus());
            },
        },
        {
            aliases: ["hidestatus", "hide status", "hiddenstatus", "hidden status"],
            description: "Show whether player names are hidden.",
            run(context) {
                context.reply(hidePlayers);
            },
        },
        {
            aliases: ["speed"],
            description: "Show the configured playback speed.",
            run(context) {
                context.reply(formatPlaybackSpeed());
            },
        },
        {
            aliases: ["pitch"],
            description: "Show the configured pitch shift.",
            run(context) {
                context.reply(`pitch shift: ${acPlaybackRate || "disabled"}`);
            },
        },
        {
            aliases: ["reverse"],
            description: "Show whether audio playback is reversed.",
            run(context) {
                context.reply(`reverse: ${acReverse}`);
            },
        },
        {
            aliases: ["skip"],
            description: "Vote to skip the current song.",
            run(context) {
                voteToSkip();
            },
        },
        {
            aliases: ["shareentries", "share entries"],
            description: "Show whether list entries are shared.",
            run(context) {
                context.reply(options.$MAl_SHARE_CHECKBOX.prop("checked"));
            },
        },
        {
            aliases: ["dd", "dropdown"],
            description: "Show whether the dropdown is enabled.",
            run(context) {
                context.reply(`dropdown: ${dropdown ? "enabled" : "disabled"}`);
            },
        },
    ];
}

// Define reorder-editor metadata and independent editor state
function createReorderEditors() {
    return {
        quizBar: {
            container: "#qpOptionContainer > div",
            listId: "mcOrderQuizBarList",
            checkboxId: "mcOrderQuizBarCheckbox",
            prefix: "mcOrderQuizBar",
            setting: "quizBarList",
            reverse: true,
            defaults: [],
            items: new Map(),
            keys: new WeakMap()
        },
        gearMenu: {
            container:
                "#optionsContainer > ul",
            listId: "mcOrderGearMenuList",
            checkboxId: "mcOrderGearMenuCheckbox",
            prefix: "mcOrderGearMenu",
            setting: "gearMenuList",
            reverse: false, defaults: [],
            items: new Map(),
            keys: new WeakMap()
        },
    };
}

// === Stored setting normalization and persistence ===

// Recognize JSON objects used by saved settings and storage import files
function isStoredRecord(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

// Validate saved timer arrays before any listener or UI reads their contents
function validSavedTimerList(value, limit = 2, increasing = false) {
    return Array.isArray(value) && value.length <= limit && value.every(time => Number.isInteger(time) && time >= 0 && time <= MAX_COMMAND_DELAY)
        && (value.length !== 2 || !increasing || value[0] < value[1]);
}

// Decode a boolean without coercing strings or numbers
function decodeSavedBoolean(value) {
    if (typeof value === "boolean") return value;
}

// Decode a string without coercing other JSON values
function decodeSavedString(value) {
    if (typeof value === "string") return value;
}

// Decode one supported named or numeric option
function decodeSavedChoice(value, choices) {
    if (choices.includes(value)) return value;
}

// Decode a finite number within the specified inclusive or exclusive bounds
function decodeSavedNumber(value, min, max, { integer = false, exclusiveMin = false, exclusiveMax = false } = {}) {
    if (!Number.isFinite(value) || (integer && !Number.isSafeInteger(value))) return;
    if (exclusiveMin ? value <= min : value < min) return;
    if (exclusiveMax ? value >= max : value > max) return;
    return value;
}

// Decode string lists into independent arrays without changing identifier casing
function decodeSavedStringList(value) {
    if (Array.isArray(value) && value.every(item => typeof item === "string")) return [...new Set(value)];
}

// Decode supported list options while discarding duplicate entries
function decodeSavedOptions(value, options) {
    if (Array.isArray(value) && value.every(item => options.includes(item))) return [...new Set(value)];
}

// Decode one field and silently replace invalid values with fresh defaults
function decodeSavedValue(value, fallback, decode) {
    if (value === undefined) return structuredClone(fallback);
    const result = decode(value, fallback);
    if (result !== undefined) return result;
    return structuredClone(fallback);
}

// Recover known map entries independently when saved values are malformed
function decodeSavedMap(value, fallback, decode) {
    if (!isStoredRecord(value)) return;
    const result = {};
    for (const [key, defaultValue] of Object.entries(fallback)) {
        result[key] = decodeSavedValue(value[key], defaultValue, decode);
    }
    return result;
}

// Decode mutually exclusive mute modes and normalize toggle ordering
function decodeSavedAutoMute(value, fallback) {
    if (!isStoredRecord(value)) return;
    const result = { ...fallback, ...value };
    if (
        !validSavedTimerList(result.mute, 2, true)
        || !validSavedTimerList(result.unmute, 2, true)
    ) {
        return;
    }
    if (!validSavedTimerList(result.toggle, Infinity)) return;
    for (const key of ["randomMute", "randomUnmute"]) {
        if (
            result[key] !== null
            && decodeSavedNumber(result[key], 1, MAX_COMMAND_DELAY, { integer: true }) === undefined
        ) {
            return;
        }
    }
    const toggle = [...new Set(result.toggle)].sort((a, b) => a - b);
    if (toggle.length === 1) return;
    if ([result.mute.length, result.unmute.length, toggle.length, result.randomMute, result.randomUnmute].filter(Boolean).length > 1) {
        return;
    }
    return { mute: [...result.mute], unmute: [...result.unmute], toggle, randomMute: result.randomMute, randomUnmute: result.randomUnmute };
}

// Decode an answer and its timing together so incomplete automation stays disabled
function decodeSavedAutoThrow(value, fallback) {
    if (!isStoredRecord(value)) return;
    const { time, text, multichoice } = { ...fallback, ...value };
    if (!validSavedTimerList(time) || (time.length === 2 && time[0] > time[1])) return;
    if (text !== null && (typeof text !== "string" || !text.trim())) return;
    if (multichoice !== null && ![1, 2, 3, 4, "random"].includes(multichoice)) return;
    if (text && multichoice) return;
    if (time.length && !text && !multichoice) return;
    return time.length ? { time: [...time], text, multichoice } : structuredClone(fallback);
}

// Decode the saved auto-start configuration without restoring runtime timers
function decodeSavedAutoStart(value) {
    if (!isStoredRecord(value)) return;
    if (decodeSavedNumber(value.delay, 0, MAX_COMMAND_DELAY, { integer: true }) === undefined) return;
    if (
        value.remaining !== null
        && decodeSavedNumber(value.remaining, 0, Number.MAX_SAFE_INTEGER, { integer: true }) === undefined
    ) {
        return;
    }
    return { delay: value.delay, remaining: value.remaining };
}

// Decode the target role and recover a malformed temporary flag independently
function decodeSavedAutoSwitch(value, fallback) {
    if (!isStoredRecord(value)) return;
    const mode = value.mode === undefined ? fallback.mode : decodeSavedChoice(value.mode, ["", "player", "spectator"]);
    if (mode === undefined) return;
    const temp = decodeSavedValue(value.temp, fallback.temp, decodeSavedBoolean);
    return { mode, temp };
}

// Accept only current invite modes or a normalized player list; booleans are unsupported
function decodeSavedAutoAcceptInvite(value) {
    if (["", "all", "friends"].includes(value)) return value;
    if (Array.isArray(value) && value.every(name => typeof name === "string" && name.trim())) {
        return [...new Set(value.map(name => name.trim().toLowerCase()))];
    }
}

// Decode playback rates within the supported range and preserve ordered pairs
function decodeSavedVideoSpeed(value) {
    if (!Array.isArray(value) || value.length > 2) return;
    if (value.some(speed => decodeSavedNumber(speed, 0.0625, 16) === undefined)) return;
    if (value.length === 2 && value[0] > value[1]) return;
    return [...value];
}

// Decode an answer-triggered skip mode or an ordered timer list
function decodeSavedAutoVoteSkip(value) {
    if (["valid", "correct"].includes(value)) return value;
    if (validSavedTimerList(value, 2, true)) return [...value];
}

// Decode player detection flags and names independently
function decodeSavedPlayerDetection(value, fallback) {
    if (!isStoredRecord(value)) return;
    return {
        invisible: decodeSavedValue(value.invisible, fallback.invisible, decodeSavedBoolean),
        players: decodeSavedValue(value.players, fallback.players, decodeSavedStringList),
    };
}

// Recover quiz-bar and gear-menu preferences independently
function decodeSavedReorder(value, fallback) {
    if (!isStoredRecord(value)) return;
    const result = {};
    for (const [key, defaultValue] of Object.entries(fallback)) {
        const decode = Array.isArray(defaultValue) ? decodeSavedStringList : decodeSavedBoolean;
        result[key] = decodeSavedValue(value[key], defaultValue, decode);
    }
    return result;
}

// Decode the nested settings shapes and filter arrays consumed by the native host window
function decodeSavedGameSettings(value, template = hostModal.DEFUALT_SETTINGS, path = "") {
    if (Array.isArray(template)) {
        return decodeSavedGameSettingsArray(value, template, path);
    }
    if (!isStoredRecord(template)) {
        if (typeof value !== typeof template) return;
        if (typeof value === "number" && !Number.isFinite(value)) return;
        return value;
    }
    if (!isStoredRecord(value)) return;

    const result = {};
    for (const [key, defaultValue] of Object.entries(template)) {
        if (!Object.hasOwn(value, key)) {
            result[key] = structuredClone(defaultValue);
            continue;
        }
        const fieldPath = path ? path + "." + key : key;
        const decoded = decodeSavedGameSettings(value[key], defaultValue, fieldPath);
        if (decoded === undefined) return;
        result[key] = decoded;
    }
    return result;
}

// Keep fixed-size setting tuples distinct from open-ended genre, tag, and vintage lists
function decodeSavedGameSettingsArray(value, template, path) {
    if (!Array.isArray(value)) return;
    if (template.length) {
        if (value.length !== template.length) return;
        const result = value.map((item, index) => decodeSavedGameSettings(item, template[index]));
        if (result.some(item => item === undefined)) return;
        return result;
    }
    if (path === "genre" || path === "tags") {
        return decodeSavedGameFilters(value);
    }
    const vintageTemplate = { years: [0, 0], seasons: [0, 3] };
    const entries = value.map(entry => decodeSavedGameSettings(entry, vintageTemplate));
    if (entries.some(entry => entry === undefined)) return;
    return entries;
}

// Normalize saved filter IDs to the numeric values AMQ accepts
function decodeSavedGameFilters(value) {
    const entries = [];
    for (const entry of value) {
        if (!isStoredRecord(entry) || ![1, 2, 3].includes(entry.state)) return;
        const id = typeof entry.id === "string" && /^\d+$/.test(entry.id) ? Number(entry.id) : entry.id;
        if (!Number.isSafeInteger(id) || id < 0) return;
        entries.push({ id, state: entry.state });
    }
    return entries;
}

// Decode room navigation state and validate solo settings before the host window reads them
function decodeSavedAutoJoinRoom(value) {
    if (value === false) return false;
    if (!isStoredRecord(value)) return;
    const result = {};
    if (value.id !== undefined) {
        if (decodeSavedNumber(value.id, 1, Number.MAX_SAFE_INTEGER, { integer: true }) === undefined) return;
        result.id = value.id;
    }
    if (value.password !== undefined) {
        if (typeof value.password !== "string") return;
        result.password = value.password;
    }
    if (value.type !== undefined) {
        if (!["solo", "ranked novice", "ranked expert", "themed", "jam", "multiplayer", "nexus coop", "nexus solo"].includes(value.type)) {
            return;
        }
        result.type = value.type;
    }
    if (result.type === undefined && result.id === undefined && value.autoLogIn !== true) return;
    if (result.type === "multiplayer" && result.id === undefined) return;
    if (result.type === "solo") {
        const settings = decodeSavedGameSettings(value.settings);
        if (settings === undefined) return;
        result.settings = settings;
    }
    for (const key of ["temp", "rejoin", "autoLogIn", "joinAsPlayer"]) {
        if (value[key] === undefined) continue;
        if (typeof value[key] !== "boolean") return;
        result[key] = value[key];
    }
    return result;
}

// Recover individual boolean flags in alert deliveries and persistence preferences
function decodeSavedBooleanMap(value, fallback) {
    return decodeSavedMap(value, fallback, decodeSavedBoolean);
}

// Recover each alert and each delivery channel independently
function decodeSavedAlerts(value, fallback) {
    return decodeSavedMap(value, fallback, decodeSavedBooleanMap);
}

// Normalize a complete startup snapshot or only the settings present in a save/import
function decodeSavedSettings(value, complete = true) {
    if (!isStoredRecord(value)) value = {};
    const result = {};
    for (const [name, rule] of Object.entries(storedSettingSchema)) {
        if (!complete && !Object.hasOwn(value, name)) continue;
        result[name] = decodeSavedValue(value[name], rule.default, rule.decode);
    }
    return result;
}

// Report a storage failure once until a subsequent write succeeds
function reportStorageError(action, error) {
    const message = action + ": " + (error.message || String(error));
    if (message === lastCommandStorageError) return;
    lastCommandStorageError = message;
    console.error("Mega Commands could not " + action + ".", error);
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

// Read saved settings and silently recover malformed values
function loadSettings() {
    const settings = decodeSavedSettings({});
    const savedSettings = readStorageObject("megaCommands");
    const validatedSettings = decodeSavedSettings(savedSettings, false);
    Object.assign(settings, validatedSettings);
    return settings;
}

// Return an independent copy of a setting already decoded by the storage schema
function cloneInitialSetting(name) {
    return structuredClone(saveData[name]);
}

// Validate storage entries and repair the script's settings before any writes
function prepareLocalStorageImport(value) {
    if (!isStoredRecord(value) || !Object.values(value).every(item => typeof item === "string")) {
        throw new Error("Expected an object containing string storage values.");
    }
    const entries = Object.entries(value);
    return entries.map(([key, text]) => {
        if (key !== "megaCommands") return [key, text];
        let parsed;
        try { parsed = JSON.parse(text); }
        catch { throw new Error("Invalid Mega Commands JSON."); }
        const settings = decodeSavedSettings(parsed, false);
        return [key, JSON.stringify(settings)];
    });
}

// Import prevalidated entries and report how much was written if storage rejects a write
function importLocalStorageEntries(value) {
    const entries = prepareLocalStorageImport(value);
    let written = 0;
    try {
        for (const [key, text] of entries) {
            localStorage.setItem(key, text);
            if (key === "megaCommands") lastSavedCommandSettings = null;
            written++;
        }
    }
    catch (error) {
        throw new Error("Import stopped after " + written + " of " + entries.length + " items: " + (error.message || String(error)));
    }
    return entries.length;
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
    try {
        const settings = {};
        settings.alerts = alerts;
        settings.autoJoinRoom = autoJoinRoom;
        settings.backgroundURL = backgroundURL;
        settings.commandPersist = commandPersist;
        settings.commandPrefix = commandPrefix;
        settings.commandPickerEnabled = commandPickerEnabled;
        settings.enableAllProfileButtons = enableAllProfileButtons;
        settings.hotKeys = hotkeyController.bindings;
        settings.lastUsedVersion = GM_info.script.version;
        settings.malClientId = malClientId;
        settings.playerDetection = playerDetection;
        settings.printLoot = printLoot;
        settings.reorder = reorder;
        settings.selfDM = selfDM;
        for (const [name, definition] of Object.entries(commandSettings)) {
            if (commandPersist[name]) {
                settings[name] = definition.serialize ? definition.serialize() : definition.get();
            }
        }
        const decoded = decodeSavedSettings(settings, false);
        const json = JSON.stringify(decoded);
        if (json === lastSavedCommandSettings) {
            lastCommandStorageError = null;
            return true;
        }
        localStorage.setItem("megaCommands", json);
        lastSavedCommandSettings = json;
        lastCommandStorageError = null;
        return true;
    }
    catch (error) {
        reportStorageError("save settings", error);
        return false;
    }
}

// Export local storage
function exportLocalStorage() {
    const date = new Date();
    const year = String(date.getFullYear());
    const month = String(date.getMonth() + 1).padStart(2, 0);
    const day = String(date.getDate()).padStart(2, 0);
    const hour = String(date.getHours()).padStart(2, 0);
    const minute = String(date.getMinutes()).padStart(2, 0);
    const second = String(date.getSeconds()).padStart(2, 0);
    const storage = { ...localStorage };
    delete storage["__paypal_storage__"];
    const fileName = `amq local storage export - ${selfName} ${year}-${month}-${day} ${hour}.${minute}.${second}.json`;
    downloadJson(storage, fileName);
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

// Describe enabled automations from their shared controls or non-window feature metadata
function getSettingSummary(name) {
    const control = commandControls[name];
    if (control) {
        if (!control.enabled()) return;
        const text = control.status();
        return text[0].toUpperCase() + text.slice(1);
    }
    return commandSettings[name].summary?.();
}

// Persist changes from commands/UI once and invalidate only the affected runtime work
function applySettingsChanges() {
    const current = {};
    for (const [name, definition] of Object.entries(commandSettings)) {
        const value = definition.serialize ? definition.serialize() : definition.get();
        current[name] = JSON.stringify(value);
    }

    const previous = committedCommandSettings;
    const changedNames = Object.keys(current).filter(name => !previous || current[name] !== previous[name]);
    if (previous) {
        for (const name of changedNames) {
            handleSettingChange(name);
        }
    }
    committedCommandSettings = current;
    if (changedNames.length || !previous || lastCommandStorageError) saveSettings();
}

// Release only the timers, mute claims, or audio work owned by a changed setting
function handleSettingChange(name) {
    if (["autoThrow", "autoVoteSkip", "autoMute"].includes(name)) cancelSongTimers(name);
    if (name === "autoMute") clearMuteReason("autoMute");
    if (name === "muteSubmit" && !muteSubmit) clearMuteReason("submit");
    if (name === "muteReplay") {
        if (muteReplay && songAutomation?.phase === "replay") {
            setMuteReason("replay", true);
        }
        else {
            clearMuteReason("replay");
        }
    }
    if (name === "acReverse" || name === "acPlaybackRate") {
        if (!acReverse && !acPlaybackRate) commandAudioRequests.clear();
        syncCustomAudio();
    }
}

// === Song automation and audio ===

// Sample a continuous range for playback rates without rounding outside its bounds
function randomNumberInRange(low, high = low) {
    return low === high ? low : low + Math.random() * (high - low);
}

// Cancel one feature's song timers, or every timer at a song/phase boundary
function cancelSongTimers(feature) {
    for (const [timer, task] of songTimers) {
        if (feature === undefined || task.feature === feature) {
            clearTimeout(timer);
            songTimers.delete(timer);
        }
    }
}

// Run deferred work only while its original song, phase, and player role remain current
function scheduleSongTask(feature, callback, delay, phase = "guess", playerOnly = false) {
    const song = songAutomation;
    if (!song) return;
    const timer = setTimeout(() => {
        if (!songTimers.has(timer)) return;
        songTimers.delete(timer);
        if (songAutomation !== song || song.phase !== phase) return;
        if (!quiz.inQuiz || quiz.infoContainer.currentSongNumber !== song.number) return;
        if (playerOnly && quiz.isSpectator) return;
        callback();
    }, delay);
    songTimers.set(timer, { feature });
    return timer;
}

// Resolve mute claims; a scheduled unmute temporarily overrides the saved manual mute choice
function getEffectiveMuteState() {
    const reasons = [...commandMuteReasons.values()];
    const unmuteWindow = commandMuteReasons.get("autoMute")?.muted === false;
    const automationMuted = reasons.some(reason => reason.muted);
    const manuallyMuted = quizVolumeMaster.muted && !unmuteWindow;
    const locked = reasons.some(reason => reason.lock);
    return { muted: automationMuted || manuallyMuted, locked };
}

// Apply independent mute reasons while preserving the user's own volume and mute choice
function applyMuteState() {
    if (!commandAudioReady) return;
    const { locked } = getEffectiveMuteState();
    $("#qpVolume").toggleClass("disabled", locked);
    quizVolumeController.adjustVolume();
}

// Change one automation's mute/lock claim without clearing another feature's claim
function setMuteReason(name, muted, lock = false) {
    commandMuteReasons.set(name, { muted, lock });
    applyMuteState();
}

// Release a feature's temporary mute and volume-control lock
function clearMuteReason(name) {
    commandMuteReasons.delete(name);
    applyMuteState();
}

// Observe manual mute/volume changes and route custom audio through the same volume choice
function setupAudioControls() {
    const setMuted = quizVolumeMaster.setMuted;
    quizVolumeMaster.setMuted = function (muted) {
        if (commandMuteReasons.get("autoMute")?.muted === false) commandMuteReasons.delete("autoMute");
        return setMuted.call(this, muted);
    };

    const adjustVolume = quizVolumeController.adjustVolume;
    quizVolumeController.adjustVolume = function () {
        // Apply temporary mute rules to the quiz without changing other controllers or saved preferences
        const userMuted = quizVolumeMaster.muted;
        quizVolumeMaster.muted = getEffectiveMuteState().muted;
        try {
            return adjustVolume.call(this);
        }
        finally {
            quizVolumeMaster.muted = userMuted;
        }
    };

    const updateVolume = quizVolumeController.updateVolume;
    quizVolumeController.updateVolume = function (volume) {
        if (commandAudioGain) commandAudioGain.gain.value = Number(volume);
        return updateVolume.call(this, sourceNode ? 0 : volume);
    };

    commandAudioReady = true;
    applyMuteState();
}

// Stop and disconnect the current one-shot source, then restore native audio routing
function stopCustomAudio() {
    commandAudioResumeToken = null;
    const node = sourceNode;
    sourceNode = null;
    commandAudioPlayback = null;
    if (node) {
        node.onended = null;
        node.stop();
        node.disconnect();
    }
    applyMuteState();
}

// Discard room-owned work so neither timers nor pending decoded audio can enter another room
function resetRoomAutomation() {
    commandRoomGeneration++;
    cancelSongTimers();
    songAutomation = null;
    commandMuteReasons.clear();
    stopCustomAudio();
    audioBuffers = {};
    commandAudioRequests.clear();
}

// Prepare audio under a captured room/song identity and ignore replaced or obsolete requests
async function prepareNextSongAudio(data) {
    if (!acReverse && !acPlaybackRate) return;
    const generation = commandRoomGeneration;
    const number = quiz.infoContainer.currentSongNumber + 1;
    const token = {};
    const url = resolveSongMediaUrl(data.videoInfo.videoMap?.catbox?.[0]);
    if (!url) return;
    commandAudioRequests.set(number, token);
    try {
        const bytes = await urlToArrayBuffer(url);
        if (
            generation !== commandRoomGeneration
            || commandAudioRequests.get(number) !== token
            || (!acReverse && !acPlaybackRate)
        ) {
            return;
        }
        const buffer = await audioContext.decodeAudioData(bytes);
        if (
            generation !== commandRoomGeneration
            || commandAudioRequests.get(number) !== token
            || (!acReverse && !acPlaybackRate)
        ) {
            return;
        }
        if (songAutomation && number < songAutomation.number) return;
        audioBuffers[number] = { startPoint: data.startPoint, playLength: data.playLength, buffer };
        if (songAutomation?.number === number) playCustomAudio();
    }
    catch (error) {
        if (
            generation === commandRoomGeneration
            && commandAudioRequests.get(number) === token
        ) {
            console.error("Audio preparation failed", error);
        }
    }
    finally {
        if (commandAudioRequests.get(number) === token) commandAudioRequests.delete(number);
    }
}

// Use CSL's start window and seek from the excerpt's end for reverse playback
function getCustomAudioStart(entry, rate) {
    const duration = entry.buffer.duration;
    const sample = entry.startPoint / 100;
    if (!quiz.cslActive) {
        return Math.max(0, Math.min(sample * duration, duration - rate * entry.playLength - 3));
    }
    const reserved = entry.playLength + (quiz.fullSongRange ? 0 : 10);
    const start = Math.floor(Math.max(0, duration - reserved) * sample);
    return acReverse ? Math.max(0, duration - start - entry.playLength) : start;
}

// Play a cached song at the current elapsed position, retaining the original buffer for toggles
function playCustomAudio() {
    stopCustomAudio();
    const song = songAutomation;
    if (!song || !quiz.inQuiz || (!acReverse && !acPlaybackRate)) return;
    const entry = audioBuffers[song.number];
    if (!entry) return;
    if (audioContext.state === "suspended") {
        const token = {};
        const generation = commandRoomGeneration;
        commandAudioResumeToken = token;
        audioContext.resume().then(() => {
            if (
                commandAudioResumeToken === token
                && commandRoomGeneration === generation
                && songAutomation === song
                && audioContext.state === "running"
            ) {
                playCustomAudio();
            }
        }).catch(error => {
            if (commandAudioResumeToken === token) commandAudioResumeToken = null;
            console.error("Audio resume failed", error);
        });
        return;
    }
    if (acReverse && !entry.reversed) {
        entry.reversed = audioContext.createBuffer(entry.buffer.numberOfChannels, entry.buffer.length, entry.buffer.sampleRate);
        for (let channel = 0; channel < entry.buffer.numberOfChannels; channel++) entry.reversed.getChannelData(channel).set(entry.buffer.getChannelData(channel));
        reverseAudioBuffer(entry.reversed);
    }
    const buffer = acReverse ? entry.reversed : entry.buffer;
    const rate = acPlaybackRate || 1;
    const elapsed = Math.max(0, (performance.now() - song.startedAt) / 1000);
    const start = getCustomAudioStart(entry, rate);
    const offset = start + elapsed * rate;
    if (offset >= buffer.duration) return;
    if (!commandAudioGain) {
        commandAudioGain = audioContext.createGain();
        commandAudioGain.connect(audioContext.destination);
    }
    const node = audioContext.createBufferSource();
    node.buffer = buffer;
    node.playbackRate.value = rate;
    node.connect(commandAudioGain);
    node.onended = () => {
        node.disconnect();
        if (sourceNode !== node) return;
        sourceNode = null;
        commandAudioPlayback = null;
        applyMuteState();
    };
    try { node.start(0, offset); }
    catch (error) {
        node.onended = null;
        node.disconnect();
        console.error("Audio start failed", error);
        return;
    }
    sourceNode = node;
    commandAudioPlayback = { reversed: acReverse };
    audioContext.resume().catch(error => {
        if (sourceNode === node) stopCustomAudio();
        console.error("Audio resume failed", error);
    });
    applyMuteState();
}

// Reconcile reverse/pitch changes without restarting a source merely to change its rate
function syncCustomAudio() {
    if (!acReverse && !acPlaybackRate) return stopCustomAudio();
    if (sourceNode && commandAudioPlayback.reversed === acReverse) sourceNode.playbackRate.value = acPlaybackRate || 1;
    else playCustomAudio();
}

// Schedule the current mute mode, clamping oversized random windows to the whole guess phase
function startSongMute() {
    cancelSongTimers("autoMute");
    clearMuteReason("autoMute");
    if (autoMute.mute.length || autoMute.unmute.length) {
        const unmute = autoMute.unmute.length > 0;
        setMuteReason("autoMute", unmute, unmute);
        scheduleSongTask("autoMute", () => setMuteReason("autoMute", !unmute, !unmute), randomIntInc(...(unmute ? autoMute.unmute : autoMute.mute)));
    }
    else if (autoMute.toggle.length) {
        setMuteReason("autoMute", false, true);
        autoMute.toggle.forEach((time, index) => scheduleSongTask("autoMute", () => setMuteReason("autoMute", index % 2 === 0, true), time));
    }
    else if (autoMute.randomMute || autoMute.randomUnmute) {
        const unmute = Boolean(autoMute.randomUnmute);
        const length = songAutomation.length;
        const duration = Math.min(length, autoMute.randomMute || autoMute.randomUnmute);
        const start = Math.floor(Math.random() * Math.max(0, length - duration));
        setMuteReason("autoMute", unmute, unmute);
        if (start === 0) setMuteReason("autoMute", !unmute, !unmute);
        else scheduleSongTask("autoMute", () => setMuteReason("autoMute", !unmute, !unmute), start);
        scheduleSongTask("autoMute", () => setMuteReason("autoMute", unmute, unmute), start + duration);
    }
}

// Start a fresh song scope and snapshot automatic answer/skip choices before scheduling them
function startSongAutomation(data) {
    cancelSongTimers();
    commandMuteReasons.clear();
    songAutomation = {
        number: data.songNumber,
        phase: "guess",
        startedAt: performance.now(),
        length: data.time * 1000
    };
    for (const number of Object.keys(audioBuffers)) {
        if (Number(number) < data.songNumber) delete audioBuffers[number];
    }
    playCustomAudio();
    if (autoHint && quiz.hintGameMode) {
        socket.sendCommand({ type: "quiz", command: "use hint", data: { hintId: autoHint } });
    }
    if (!quiz.isSpectator && autoThrow.time.length) {
        const { text, multichoice, time } = autoThrow;
        if (text) scheduleSongTask("autoThrow", () => {
            quiz.answerInput.setNewAnswer(text);
        }, randomIntInc(...time), "guess", true);
        else if (multichoice && quiz.answerInput.multipleChoice.displayed) {
            const index = multichoice === "random" ? randomIntInc(0, 3) : multichoice - 1;
            scheduleSongTask("autoThrow", () => {
                quiz.answerInput.multipleChoice.handleClick(quiz.answerInput.multipleChoice.answerOptions[index]);
            }, randomIntInc(...time), "guess", true);
        }
    }
    if (!quiz.isSpectator && Array.isArray(autoVoteSkip) && autoVoteSkip.length) {
        scheduleSongTask("autoVoteSkip", () => {
            if (!quiz.skipController._toggled) quiz.skipClicked();
        }, randomIntInc(...autoVoteSkip), "guess", true);
    }
    startSongMute();
    applyMuteState();
}

// End guessing without letting delayed answer/mute work escape into replay
function finishGuessAutomation() {
    cancelSongTimers();
    if (songAutomation) songAutomation.phase = "replay";
    clearMuteReason("autoMute");
}

// Run a delayed room action only while its original room is current
function scheduleRoomAction(action, delay) {
    const generation = commandRoomGeneration;
    return setTimeout(() => { if (generation === commandRoomGeneration) action(); }, delay);
}

// Share successful join/spectate initialization while retaining their distinct log labels
function handleRoomEntry(data, action) {
    if (data.error) {
        autoJoinRoom = false;
        saveSettings();
        return;
    }
    if (lobby.inLobby) {
        for (const name of ["autoReady", "autoStart", "autoPause", "autoHost", "autoInvite", "autoAcceptInvite"]) {
            const text = getSettingSummary(name);
            if (text) sendSystemMessage(text);
        }
        if (autoSwitch.mode) scheduleRoomAction(checkAutoSwitch, 100);
    }
    if (hidePlayers) {
        if (lobby.inLobby) lobbyHidePlayers();
        else if (quiz.inQuiz) quizHidePlayers();
    }
}

// === Command argument parsing and lookup ===

// Resolve exact IDs/names or a unique partial name, preserving ambiguity for caller feedback
function resolveNameOrId(names, text) {
    const query = text.trim().toLowerCase().replace(/\s+/g, " ");
    if (!query) return { state: "unknown", query };
    const id = parseBoundedInteger(query, 1);
    if (!Number.isNaN(id)) return Object.hasOwn(names, id)
        ? { state: "resolved", id, name: names[id] }
        : { state: "unknown", query };
    const entries = Object.entries(names);
    const exact = entries.find(([, name]) => name.toLowerCase() === query);
    if (exact) return { state: "resolved", id: Number(exact[0]), name: exact[1] };
    const matches = entries.filter(([, name]) => name.toLowerCase().includes(query));
    return matches.length === 1
        ? { state: "resolved", id: Number(matches[0][0]), name: matches[0][1] }
        : { state: matches.length ? "ambiguous" : "unknown", query };
}

// Resolve a comma-separated list and report invalid entries before applying any results
function resolveListEntries(context, resolveEntry) {
    const queries = context.argsText.split(",").map(value => value.trim()).filter(Boolean);
    const results = queries.map(resolveEntry);
    const invalid = results.filter(result => result.state !== "resolved");
    if (!queries.length || invalid.length) {
        context.reply(invalid.length ? invalid.map(result => `${result.state}: ${result.query}`).join(", ") : "Specify at least one name or ID.", true);
        return;
    }
    return results;
}

// Resolve names and IDs for lookup commands, returning each ID once
function resolveNameOrIdList(context, names) {
    const results = resolveListEntries(context, query => resolveNameOrId(names, query));
    if (!results) return;
    return [...new Map(results.map(result => [result.id, result])).values()];
}

// Apply a complete genre or tag list with an optional inclusion marker on each entry
function applyRoomFilter(context, setting, names) {
    if (!context.args.length) return changeGameSettings({ [setting]: [] });

    const { INCLUDE, EXCLUDE, ONE_OFF } = DROPDOWN_INCLUSION_SETTINGS;
    const markers = { "+": INCLUDE, "-": EXCLUDE, "~": ONE_OFF };
    const matches = resolveListEntries(context, entry => {
        const filterState = markers[entry[0]];
        const nameOrId = filterState === undefined ? entry : entry.slice(1).trim();
        if (!nameOrId) return { state: "missing name or ID after marker", query: entry };
        if (Object.hasOwn(markers, nameOrId[0])) return { state: "use only one filter marker", query: entry };
        const result = resolveNameOrId(names, nameOrId);
        return { ...result, filterState: filterState ?? INCLUDE };
    });
    if (!matches) return;

    const filters = new Map();
    for (const { id, name, filterState } of matches) {
        const previous = filters.get(id);
        if (previous !== undefined && previous !== filterState) {
            return context.reply(`Conflicting filter markers for ${name}. Choose one state per genre or tag.`, true);
        }
        filters.set(id, filterState);
    }
    return changeGameSettings({ [setting]: Array.from(filters, ([id, state]) => ({ id, state })) });
}

// Update the prefix input and Active tab command labels when the prefix changes
function setCommandPrefix(prefix) {
    commandPrefix = prefix;
    $("#mcCommandPrefixInput").val(prefix);
    for (const { $command, entry } of activeCommandViews.values()) {
        $command.text((entry.prefix ?? prefix) + entry.aliases[0]);
    }
    saveSettings();
}

// Require a stable nonempty prefix that can be recognized again after reloading settings
function validCommandPrefix(value) {
    return typeof value === "string" && value.length >= 1 && value.length <= 2 && !/\s/.test(value);
}

// Parse a complete finite number within the supplied bounds, or return NaN
function parseBoundedNumber(value, min = -Infinity, max = Infinity) {
    const text = String(value ?? "").trim();
    if (typeof value !== "number" && !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return NaN;
    const number = Number(value);
    return Number.isFinite(number) && number >= min && number <= max ? number : NaN;
}

// Parse a complete safe integer within the supplied bounds, or return NaN
function parseBoundedInteger(value, min = -Number.MAX_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER) {
    if (!/^[+-]?\d+$/.test(String(value ?? "").trim())) return NaN;
    const number = parseBoundedNumber(value, min, max);
    return Number.isSafeInteger(number) ? number : NaN;
}

// Convert valid seconds to milliseconds within the browser timer limit
function parseDelayMs(value, min = 0) {
    const seconds = parseBoundedNumber(value, min, MAX_COMMAND_DELAY / 1000);
    return Number.isNaN(seconds) ? NaN : Math.floor(seconds * 1000);
}

// Parse and validate a time, an ordered range, or a list of times
function parseTimeListMs(text, limit = 2, { range = true, min = 0 } = {}) {
    const parts = text.trim().split(/\s*(?:,|-|\s+)\s*/);
    if (parts.length > limit) return;
    const times = parts.map(value => parseDelayMs(value, min));
    if (times.some(Number.isNaN) || (range && times.length === 2 && times[0] > times[1])) return;
    return times;
}

// Read one value or two endpoints separated by whitespace, a comma, or a dash
function parseRangeEndpoints(text) {
    const match = /^([^\s,-]+)(?:(?:\s*[-,]\s*|\s+)([^\s,-]+))?$/.exec(text.trim());
    return match ? match.slice(1).filter(value => value !== undefined) : undefined;
}

// Validate a single integer or an ascending integer range without loose separators
function parseIntegerRange(text, min = 0, max = Number.MAX_SAFE_INTEGER) {
    const parts = parseRangeEndpoints(text);
    if (!parts) return;
    const values = parts.map(value => parseBoundedInteger(value, min, max));
    if (values.some(Number.isNaN) || (values.length === 2 && values[0] > values[1])) return;
    return values;
}

// Resolve the one-bound or two-bound numeric form shared by both roll commands
function parseRollBounds(args) {
    if (args.length < 1 || args.length > 2) return;
    const values = args.map(value => parseBoundedInteger(value));
    if (values.some(Number.isNaN)) return;
    const [low, high] = values.length === 1 ? [1, values[0]] : values;
    if (low > high || !Number.isSafeInteger(high - low + 1)) return;
    return [low, high];
}

// Preserve the original text after a requested number of whitespace-delimited arguments
function getRemainingArgsText(text, count = 1) {
    for (let index = 0; index < count; index++) text = text.replace(/^\S+(?:\s+|$)/, "");
    return text;
}

// Read a positive room ID and preserve the optional password exactly after its separator
function parseRoomJoinArgs(context) {
    const id = parseBoundedInteger(context.args[0], 1);
    if (Number.isNaN(id)) return;
    return { id, password: context.argumentTail(1) };
}

// Normalize and deduplicate comma- or whitespace-separated option lists
function parseOptionList(text) {
    return [...new Set(text.toLowerCase().split(/[\s,]+/).filter(Boolean))];
}

// Resolve a complete named option without accepting inherited object properties
function getOptionByAlias(aliases, text) {
    return Object.hasOwn(aliases, text) ? aliases[text] : undefined;
}

// Parse a named mode or the validated compact letters used by checkbox commands
function parseAliasOrFlags(text, aliases, letters) {
    const named = getOptionByAlias(aliases, text);
    if (named !== undefined) return named;
    return text && [...text].every(letter => letters.includes(letter)) ? text : undefined;
}

// Parse multichoice answers consistently in chat and the active-command window
function parseMultichoiceAnswer(text) {
    return getOptionByAlias(multichoiceValues, text.trim().toLowerCase());
}

// Separate timing from a literal answer while keeping numeric words in timed text intact
function parseTimedAnswer(context, choice) {
    const { args, argsText } = context;
    let timing = args[0];
    let answer = context.argumentTail(1);
    const spacedRange = /^(\S+)\s+-\s+(\S+)\s+([\s\S]+)$/.exec(argsText);
    if (spacedRange) {
        timing = `${spacedRange[1]}-${spacedRange[2]}`;
        answer = spacedRange[3];
    }
    else if (choice && args.length === 3) {
        timing = `${args[0]} ${args[1]}`;
        answer = args[2];
    }
    const time = parseTimeListMs(timing);
    if (!time || !answer.trim()) return;
    return { time, answer: choice ? answer.trim() : answer };
}

// Apply any of the four auto-throw commands to the shared answer automation
function runAutoThrowCommand(context, mode) {
    const { args, argsText, reply } = context;
    if (!args.length) {
        return applyCommandControl("autoThrow", { time: [], text: null, multichoice: null }, context);
    }
    if (mode === "text") {
        const text = translateShortcodeToUnicode(argsText).text;
        return applyCommandControl("autoThrow", { time: [0], text, multichoice: null }, context, () => `auto throwing: ${text}`);
    }
    if (mode === "choice") {
        const multichoice = parseMultichoiceAnswer(argsText);
        if (args.length !== 1 || multichoice === undefined) return reply("Choose 1–4 or random.", true);
        return applyCommandControl("autoThrow", { time: [100], text: null, multichoice }, context,
            () => `auto throwing multichoice item: ${multichoice}`);
    }

    const parsed = parseTimedAnswer(context, mode === "timedChoice");
    if (!parsed) return reply("Use one nonnegative time or an ordered range, followed by text or a choice.", true);

    const { time, answer } = parsed;
    const seconds = time.map(value => value / 1000).join("-");
    if (mode === "timedText") {
        const text = translateShortcodeToUnicode(answer).text;
        return applyCommandControl("autoThrow", { time, text, multichoice: null }, context,
            () => `auto throwing: ${text} after ${seconds} seconds`);
    }
    const multichoice = parseMultichoiceAnswer(answer);
    if (multichoice === undefined) return reply("Choose 1–4 or random.", true);
    return applyCommandControl("autoThrow", { time, text: null, multichoice }, context,
        () => `auto throwing multichoice item: ${multichoice} after ${seconds} seconds`);
}

// Validate one mute mode into the shared, mutually exclusive automation state
function parseAutoMuteOptions(mode, text) {
    const value = { mute: [], unmute: [], toggle: [], randomMute: null, randomUnmute: null };
    if (!text.trim()) return value;

    if (mode === "randomMute" || mode === "randomUnmute") {
        const duration = parseDelayMs(text, 0.001);
        if (Number.isNaN(duration)) return;
        value[mode] = duration;
        return value;
    }
    if (mode === "toggle") {
        const times = parseTimeListMs(text, Infinity, { range: false });
        if (!times) return;
        const distinctTimes = [...new Set(times)].sort((left, right) => left - right);
        if (distinctTimes.length < 2) return;
        value.toggle = distinctTimes;
        return value;
    }
    if (mode !== "mute" && mode !== "unmute") return;
    const times = parseTimeListMs(text);
    if (!times) return;
    if (times.length === 2 && times[0] === times[1]) return;
    value[mode] = times;
    return value;
}

// Apply a mute command only after its complete timing input has been validated
function handleAutoMuteArgs(context, mode) {
    const value = parseAutoMuteOptions(mode, context.argsText);
    if (!value) return context.reply(commandControls.autoMute.invalid, true);
    return applyCommandControl("autoMute", value, context);
}

// Compile underscore wildcards while treating every other regex character literally
function createLookupPattern(query) {
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp("^" + escaped.replaceAll("_", "\\S") + "$");
}

// Read the displayed media-host label using URL parsing rather than a hostname regex
function getVideoHostLabel(url) {
    if (!url) return "?";
    return new URL(url, location.href).hostname.split(".")[0] || "?";
}

// Apply the user's title preference with the same English-to-romaji fallback everywhere
function getPreferredAnimeTitle(title) {
    if (options.useRomajiNames) return title.romaji;
    return title.english || title.romaji;
}

// Fetch a provider list while preserving the distinction between empty lists and failures
async function fetchProviderAnimeList(provider, username) {
    return provider === "anilist" ? getAnilistAnimeList(username) : getMALAnimeList(username);
}

// Select a player collection for roll and shuffle without changing its original array
function getPlayerCandidates(mode, team = getTeamNumber(selfName)) {
    if (mode === "player") return getPlayerList();
    if (mode === "otherplayer") return getPlayerList().filter(name => name !== selfName);
    if (mode === "spectator") return getSpectatorList();
    const names = getTeamList(team);
    return mode === "otherteammate" ? names.filter(name => name !== selfName) : names;
}

// Validate the auto-start delay and finite or unlimited repeat count
function parseAutoStartOptions(delayText, remainingText, minimumRemaining = 0) {
    const delay = parseDelayMs(delayText === "" ? "0" : delayText);
    const text = String(remainingText ?? "").trim().toLowerCase();
    const remaining = ["infinity", "inf", "∞", "null", ""].includes(text) ? null : parseBoundedInteger(text, minimumRemaining);
    if (Number.isNaN(delay) || Number.isNaN(remaining)) return;
    return { delay, remaining };
}

// Restore valid auto-start settings with fresh runtime timer state
function createAutoStartState({ delay, remaining }) {
    return { delay, remaining, timer: null, timerRunning: false };
}

// Clear scheduled auto-start work and invalidate callbacks already queued
function cancelAutoStart() {
    clearTimeout(autoStartCheckTimer);
    clearTimeout(autoStart.timer);
    autoStartCheckTimer = null;
    autoStart.timer = null;
    autoStart.timerRunning = false;
    autoStartGeneration++;
}

// Deduct one auto-start use, save the count, and refresh its control
function consumeAutoStart() {
    if (autoStart.remaining !== null) autoStart.remaining--;
    saveSettings();
    refreshActiveRows("autoStart", false);
}

// Cancel pending rejoin timers and release their waiting operations
function cancelRejoin() {
    if (rejoinActionDepth || !rejoinOperation) return;
    const operation = rejoinOperation;
    rejoinOperation = null;
    for (const [timer, resolve] of operation.timers) {
        clearTimeout(timer);
        resolve(false);
    }
    operation.timers.clear();
}

// Wait for a rejoin delay, resolving false if the operation is cancelled
function waitForRejoin(operation, delay) {
    return new Promise(resolve => {
        if (rejoinOperation !== operation) return resolve(false);
        const timer = setTimeout(() => {
            operation.timers.delete(timer);
            resolve(rejoinOperation === operation);
        }, delay);
        operation.timers.set(timer, resolve);
    });
}

// Run a current rejoin action without treating its navigation as a manual override
function runRejoinAction(operation, action) {
    if (rejoinOperation !== operation) return;
    rejoinActionDepth++;
    try { return action(); }
    finally { rejoinActionDepth--; }
}

// Invalidate pending room actions when the active view changes
function handleRoomNavigation(view) {
    resetRoomAutomation();
    cancelAutoStart();
    if (rejoinOperation?.expectedView === view) {
        rejoinOperation.expectedView = null;
        return;
    }
    cancelRejoin();
}

// Cancel room automation before native room actions and track the selected ranked division
function installRoomActionHooks() {
    for (const [owner, methods] of [
        [roomBrowser, ["fireJoinLobby", "fireSpectateGame", "host"]],
        [hostModal, ["displayHostSolo"]],
        [options, ["logout"]],
        [lobby, ["leave"]],
        [ranked, ["joinRankedLobby", "joinRankedGame"]],
    ]) {
        for (const name of methods) {
            const original = owner[name];
            if (typeof original !== "function") continue;
            owner[name] = function (...args) {
                rankedDivisionId = owner === ranked ? args[0] : undefined;
                resetRoomAutomation();
                cancelRejoin();
                cancelAutoStart();
                return original.apply(this, args);
            };
        }
    }
}

// === Command controls and task scheduling ===

// Keep the repeat-count display consistent between command responses and the Active tab
function getAutoStartStatus() {
    if (autoStart.remaining === 0) return "auto start game disabled";
    const delay = autoStart.delay / 1000;
    const remaining = autoStart.remaining === null ? "∞" : autoStart.remaining;
    return `auto start game enabled (delay: ${delay}s, remaining: ${remaining})`;
}

// Explain the selected invite policy without changing its accepted storage representations
function getAutoAcceptInviteStatus() {
    if (autoAcceptInvite === "all") return "auto accept invite from everyone";
    if (autoAcceptInvite === "friends") return "auto accept invite from friends";
    if (Array.isArray(autoAcceptInvite)) {
        return `auto accept invite only from ${autoAcceptInvite.join(", ")}`;
    }
    return "auto accept invite disabled";
}

// Include the replay-setting reminder only for correct-answer skipping
function getAutoVoteSkipStatus() {
    if (autoVoteSkip === "valid") return "auto vote skip after first valid answer on team enabled";
    if (autoVoteSkip === "correct") {
        const reminder = options.autoVoteSkipReplay ? " (please disable replay phase skip in settings)" : "";
        return `auto vote skip correct answers only${reminder}`;
    }
    if (!autoVoteSkip.length) return "auto vote skip disabled";
    const seconds = autoVoteSkip.map(time => time / 1000).join("-");
    return `auto vote skip after ${seconds} seconds`;
}

// Serialize operations by key and let later work proceed after a failure
function queueTaskByKey(key, operation) {
    const previous = commandTasks.get(key) || Promise.resolve();
    const task = previous.catch(() => { }).then(operation);
    commandTasks.set(key, task);
    // Remove the queue key only if no newer task has replaced this one
    const cleanup = () => {
        if (commandTasks.get(key) === task) commandTasks.delete(key);
    };
    task.then(cleanup, cleanup);
    return task;
}

// Send requests one at a time per response event and clean up the listener after a reply or timeout
function requestSocketResponse(event, command, { accept = () => true, timeout = 10000 } = {}) {
    return queueTaskByKey("socket:" + event, () => new Promise((resolve, reject) => {
        let listener;
        let timer;
        let finished = false;
        // Settle once and release the timeout and response listener
        const finish = (error, data) => {
            if (finished) return;
            finished = true;
            clearTimeout(timer);
            listener?.unbindListener();
            if (error) reject(error);
            else resolve(data);
        };
        try {
            listener = new Listener(event, data => {
                try {
                    if (accept(data)) finish(null, data);
                }
                catch (error) { finish(error); }
            });
            timer = setTimeout(() => finish(new Error(`Timed out waiting for ${event}`)), timeout);
            listener.bindListener();
            socket.sendCommand(command);
        }
        catch (error) { finish(error); }
    }));
}

// Request your current game invite and ignore invites from other players
function requestOwnGameInvite() {
    return requestSocketResponse("game invite", {
        type: "social", command: "invite to game", data: { target: selfName },
    }, { accept: data => data.sender === selfName });
}

// Fetch the online player list through the managed socket request lifecycle
function requestOnlineUsers() {
    return requestSocketResponse("all online users", { type: "social", command: "get online users" });
}

// Resolve status aliases, including multiword names, to a client status key
function parseSocialStatus(text) {
    const alias = text.toLowerCase().replace(/\s+/g, "");
    return Object.hasOwn(socialStatusAliases, alias) ? socialStatusAliases[alias] : undefined;
}

// Shuffle existing teams and format selected players or their complete relay order
function buildExistingRollTeamLines(teams, count) {
    return teams.map(([team, names]) => {
        const shuffled = shuffleArray([...names]);
        const members = count === undefined ? shuffled.join(" ➜ ") : shuffled.slice(0, count).join(", ");
        return `Team ${team}: ${members}`;
    });
}

// Validate an existing-team roll, then queue its results at the mode's usual interval
function rollExistingTeams(context, mode) {
    const { args, reply } = context;
    const relay = mode === "relay";
    if (args.length > (relay ? 1 : 2)) return reply("Use playerteam [count] or relay.", true);
    const teams = Object.entries(getTeamMap()).sort(([a], [b]) => Number(a) - Number(b));
    if (!teams.length) return reply("no teams", true);
    const teamMode = quiz.inQuiz ? quiz.teamMode : lobby.settings.teamSize > 1;
    if (!teamMode) return reply("team size must be greater than 1", true);
    const count = parseBoundedInteger(args[1] ?? 1, 1);
    if (Number.isNaN(count)) return reply("Use a positive player count.", true);
    if (!relay && teams.some(([, names]) => names.length < count)) {
        return reply("Every team must contain at least that many players.", true);
    }
    const lines = buildExistingRollTeamLines(teams, relay ? undefined : count);
    return queueRollReplies(context, lines, relay ? 100 : 200);
}

// Shuffle a copy of the player list into numbered teams of the requested size
function buildRandomRollTeamLines(players, size) {
    const shuffled = shuffleArray([...players]);
    const lines = [];
    for (let index = 0; index < shuffled.length; index += size) {
        lines.push(`Team ${lines.length + 1}: ${shuffled.slice(index, index + size).join(", ")}`);
    }
    return lines;
}

// Match a friend snapshot to the server's online names while preserving display order
async function fetchFriendPresence() {
    const friends = getAllFriends();
    const offlineFriends = Object.keys(socialTab.offlineFriends);
    const friendSet = new Set(friends);
    const users = await requestOnlineUsers();
    const onlineSet = new Set(users);
    return {
        total: friends.length,
        online: users.filter(name => friendSet.has(name)),
        offline: friends.filter(name => !onlineSet.has(name)),
        invisible: offlineFriends.filter(name => onlineSet.has(name)),
    };
}

// Count friends using the same snapshot and online membership as the listing commands
async function countFriendsByPresence(online) {
    const status = await fetchFriendPresence();
    return online ? status.total - status.offline.length : status.offline.length;
}

// Format a rounded playback time without losing the carry into the next minute
function formatPlaybackTime(seconds) {
    const total = Math.round(seconds);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

// Validate the provider, single username, and optional status flags before changing any lists
function parseAnimeListArgs(context) {
    const { args, argsLower, reply } = context;
    const key = animeListProviderAliases.get(argsLower[0]);
    if (key === undefined) {
        reply("invalid list type", true);
        return;
    }
    if (args.length < 2 || args.length > 3) {
        reply(animeListHelp, true);
        return;
    }
    const states = argsLower[2];
    if (states !== undefined && states !== "all" && states !== "none" && !/^[wchdp]+$/.test(states)) {
        reply("Use status letters w, c, h, d, p, or all/none.", true);
        return;
    }
    return { key, username: args[1], states };
}

// Update one anime-list provider and its input after the server accepts the change
async function setAnimeListProvider(key, username) {
    const provider = animeListProviders[key];
    const data = await requestSocketResponse("anime list update result", {
        type: "library", command: "update anime list", data: { newUsername: username, listType: provider.listType },
    });
    if (!data.success) throw new Error(`${provider.label} list update failed`);
    $(provider.selector).val(username);
}

// Clear the requested anime-list providers one at a time
async function clearAnimeListProviders(keys) {
    for (const key of keys) {
        const provider = animeListProviders[key];
        if ($(provider.selector).val() || $(provider.updated).text()) await setAnimeListProvider(key, "");
    }
}

// Set the new list successfully before clearing other providers and changing statuses
function updateAnimeList(key, username, states, clear = Object.keys(animeListProviders).filter(other => other !== key)) {
    if (!Object.hasOwn(animeListProviders, key)) return Promise.reject(new Error("invalid list type"));
    return queueTaskByKey("anime list transaction", async () => {
        await setAnimeListProvider(key, username);
        if (states) setAnimeListStatuses(states);
        try { await clearAnimeListProviders(clear); }
        catch (error) { throw new Error(`${animeListProviders[key].label} updated, but clearing other lists failed: ${error.message}`); }
    });
}

// Apply anime-list status flags from their shorthand letters or "all"
function setAnimeListStatuses(states) {
    const all = states === "all";
    setAllStatusCheckboxes(...["w", "c", "h", "d", "p"].map(state => all || states.includes(state)));
}

// Stop the active countdown and clear its timer and remaining time
function stopCountdown() {
    clearInterval(countdownInterval);
    countdownInterval = null;
    countdown = null;
}

// Replace the countdown and start the game only if the lobby is still ready
function startCountdown(seconds, context) {
    stopCountdown();
    countdown = seconds;
    context.reply(`Game starting in ${countdown} seconds`);
    const interval = setInterval(() => {
        if (countdownInterval !== interval) return;
        if (!lobby.inLobby) return stopCountdown();
        if (countdown < 1) {
            stopCountdown();
            if (!lobby.isHost) context.reply("failed to start: not host");
            else if (!allPlayersReady()) context.reply("failed to start: not all players ready");
            else lobby.fireMainButtonEvent(true);
        }
        else {
            if (countdown % 10 === 0 || countdown <= 5) context.reply(countdown);
            countdown--;
        }
    }, 1000);
    countdownInterval = interval;
}

// Apply optional lowercase or uppercase formatting to a list of names
function formatNameList(list, mode) {
    if (getOptionByAlias(nameFormatAliases, mode) === "lower") return list.map(name => name.toLowerCase());
    if (getOptionByAlias(nameFormatAliases, mode) === "upper") return list.map(name => name.toUpperCase());
    return list;
}

// Validate an artist/group ID and reply with the name returned by the shared hover endpoint
async function replyWithArtistOrGroupName(context, kind) {
    if (context.args.length !== 1) return context.reply(`Use one positive ${kind} ID.`, true);
    const id = parseBoundedInteger(context.args[0], 1);
    if (Number.isNaN(id)) return context.reply("invalid number", true);
    const data = await requestSocketResponse("artist hover information", {
        type: "library", command: "artist hover information", data: { [`${kind}Id`]: id },
    }, { timeout: 2000 });
    context.reply(data.hoverInfo.name);
}

// List lookup keys or reply with the value of a matching key
function replyLookup(context, values) {
    if (!context.args.length) return context.reply(Object.keys(values).join(", "));
    const query = context.argsText.trim().toLowerCase();
    const key = Object.keys(values).find(key => key.toLowerCase() === query);
    if (key !== undefined) context.reply(values[key]);
}

// Configure the daily-quest answer to submit after a random 3-5 second delay
function questAutoThrow(context, anime) {
    applyCommandControl("autoThrow", { time: [3000, 5000], text: anime, multichoice: null }, context,
        () => `auto throwing: ${anime} after 3-5 seconds`);
}

// Select a daily-quest anime and prepare its settings update without applying it yet
function selectDailyQuest(context) {
    const { args, argsLower, reply } = context;
    const mode = getOptionByAlias(dailyQuestAliases, argsLower[0]);
    if (!args.length) {
        reply("Use detect, random count, kutd, op, ed, in, or comma-separated genres.", true);
        return;
    }
    if (mode !== undefined && args.length !== (mode === "random" ? 2 : 1)) {
        reply("Use one quest option, or random followed by a positive genre count.", true);
        return;
    }
    if (mode === "detect") return detectDailyQuest(context);
    if (mode === "random") {
        const count = parseBoundedInteger(argsLower[1], 1, Object.keys(idTranslator.genreNames).length);
        if (Number.isNaN(count)) {
            reply("invalid number", true);
            return;
        }
        const ids = shuffleArray(Object.keys(idTranslator.genreNames).map(id => parseBoundedInteger(id))).slice(0, count);
        reply(`Genre: ${ids.map(id => idTranslator.genreNames[id]).join(", ")}`, true);
        const anime = findAnimeMatchingAllGenres(ids);
        if (!anime) {
            reply("no anime found for those genres", true);
            return;
        }
        reply(anime);
        return { anime, apply: () => matchSettingsToAnime(anime) };
    }
    if (mode === "kutd") {
        const anime = "MF Ghost 3rd Season";
        reply(anime);
        return { anime, apply: () => matchSettingsToAnime(anime) };
    }
    if (["OP", "ED", "IN"].includes(mode)) {
        return { anime: dqTypeMap[mode], apply: () => matchSettingsToType(mode) };
    }
    const matches = resolveNameOrIdList(context, idTranslator.genreNames);
    if (!matches) return;
    const anime = findAnimeMatchingAllGenres(matches.map(result => result.id));
    if (!anime) {
        reply("no anime found for those genres", true);
        return;
    }
    reply(anime);
    return { anime, apply: () => matchSettingsToAnime(anime) };
}

// Prefer incomplete genre quests, then fall back to the first incomplete song-type quest
function detectDailyQuest(context) {
    const { reply } = context;
    const genreIdsByName = {};
    for (const [id, name] of Object.entries(idTranslator.genreNames)) {
        genreIdsByName[name.toLowerCase()] = Number(id);
    }
    const genreQuests = Object.values(qusetContainer.questMap).filter(quest => {
        return quest.name.includes("_fan") && quest.state !== quest.targetState;
    });
    const genreIds = genreQuests.map(quest => {
        const genreName = quest.name.split(".")[2].replace("_fan", "").replaceAll("_", " ");
        return genreIdsByName[genreName];
    });
    if (genreIds.length) {
        const anime = findAnimeWithMostMatchingGenres(genreIds);
        if (!anime) {
            reply("no anime found for those genres", true);
            return;
        }
        const matchedGenres = dqMap[anime].genre.filter(id => genreIds.includes(id)).map(id => idTranslator.genreNames[id]);
        const remainingSongs = Math.max(...genreQuests.map(quest => quest.targetState - quest.state));
        reply(`Matched (${matchedGenres.length}/${genreIds.length}) ${matchedGenres.join(", ")}`, true);
        return { anime, apply: () => matchSettingsToAnime(anime, remainingSongs) };
    }
    const songTypeQuests = Object.values(qusetContainer.questMap).filter(quest => quest.name.includes("dont_skip") && quest.state !== quest.targetState);
    if (!songTypeQuests.length) {
        reply("no incomplete genre or type quests detected", true);
        return;
    }
    const songTypes = { openings: "OP", endings: "ED", inserts: "IN" };
    const type = songTypes[songTypeQuests[0].name.split(".")[2].split("_")[2]];
    const anime = dqTypeMap[type];
    if (anime) {
        const remainingSongs = songTypeQuests[0].targetState - songTypeQuests[0].state;
        reply("Quest type: " + type);
        return { anime, apply: () => matchSettingsToType(type, remainingSongs) };
    }
    return;
}

// Run a command and report failures through its original reply destination
async function executeCommand(entry, context) {
    try { return await entry.run(context); }
    catch (error) {
        console.error(`Command ${context.command} failed`, error);
        context.reply(`Command failed: ${error.message || error}`, true);
    }
    finally { applySettingsChanges(); }
}

// Build parsed arguments and reply helpers for chat, hotkeys, and remote commands
function createCommandContext(messageText, type, target, source = "chat", { prefix = commandPrefix, sender } = {}) {
    const input = messageText.trimStart();
    const match = /^(\S+)(?:\s+([\s\S]*))?$/.exec(input);
    const token = match?.[1] || "";
    const command = token.startsWith(prefix) ? token.slice(prefix.length).toLowerCase() : "";
    const argsText = match?.[2] || "";
    const args = argsText.trim() ? argsText.trim().split(/\s+/) : [];
    const argsLower = args.map(value => value.toLowerCase());
    const optionsText = argsLower.join(" ");
    return {
        messageText, command, args, argsLower, argsText, optionsText, type, target, source, sender,
        // Preserve literal bodies such as passwords and direct messages after positional arguments
        argumentTail: (count = 1) => getRemainingArgsText(argsText, count),
        // Preserve the original debug command's local context
        content: messageText.toLowerCase(), split: [token.toLowerCase(), ...argsLower],
        reply: (message, system = false) => source === "hotkey"
            ? sendSystemMessage(message)
            : sendMessage(message, type, target, system),
        local: (message, details) => sendSystemMessage(message, details),
    };
}

// Execute a shortcut through the same validation and context as its chat command
function executeHotkeyCommand(command, args = []) {
    const entry = commandRouter.get(command);
    const messageText = [commandPrefix + entry.aliases[0], ...args].join(" ");
    return executeCommand(entry, createCommandContext(messageText, undefined, undefined, "hotkey"));
}

// Connect configured shortcuts to the command router
function setupHotkeys() {
    hotkeyController.start();
}

// Parse a personal command from chat, team chat, Nexus, or an outgoing DM
async function parseCommand(messageText, type, target) {
    if (!messageText.trimStart().startsWith(commandPrefix)) return;
    const context = createCommandContext(messageText, type, target);
    if (
        context.command === "commands"
        && context.argsLower.length === 1
        && context.argsLower[0] === "on"
    ) {
        commands = true;
    }
    if (!commands) return;
    const entry = commandRouter.get(context.command);
    if (entry && (!entry.matches || entry.matches(context))) return executeCommand(entry, context);
}

// Actions shared by personal commands and remote handlers
// Check whether the current player can change their ready status
function canToggleLobbyReady() {
    return lobby.inLobby && !lobby.isHost && !lobby.isSpectator && !isQuizOfTheDay();
}

// Toggle ready only when you are a player in an eligible lobby
function toggleLobbyReady() {
    if (canToggleLobbyReady()) {
        lobby.fireMainButtonEvent();
    }
}

// Vote to skip only during a quiz and when a vote has not already been sent
function voteToSkip() {
    if (quiz.inQuiz && !quiz.skipController._toggled) quiz.skipClicked();
}

// Resolve one explicit username, with DM fallback only for commands that opt into it
function resolvePlayerArgument(context, { dm = false } = {}) {
    if (context.args.length === 1) return resolvePlayerNameCase(context.argsLower[0]);
    if (!context.args.length && dm && context.type === "dm") return context.target;
}

// Resolve an unambiguous room name or an opted-in DM target that is already in the room
function resolveRoomPlayerArgument(context, { dm = false } = {}) {
    if (context.args.length === 1) {
        const name = resolveRoomPlayerName(context.argsLower[0]);
        if (isInYourRoom(name)) return resolvePlayerNameCase(name);
        return;
    }
    if (
        !context.args.length
        && dm
        && context.type === "dm"
        && isInYourRoom(context.target)
    ) {
        return context.target;
    }
}

// Toggle the single-use lobby switch shared by join and spectate during a quiz
function toggleOneTimeAutoSwitch(context, mode) {
    const enabled = !autoSwitch.temp;
    autoSwitch.mode = enabled ? mode : "";
    autoSwitch.temp = enabled;
    context.reply(enabled ? `auto switching to ${mode} on lobby (single use)` : "auto switch disabled", true);
}

// Send a host transfer through the current lobby or Nexus action
function transferRoomHost(name) {
    if (lobby.inLobby || quiz.inQuiz || battleRoyal.inView) {
        lobby.promoteHost(name);
    }
    else if (nexus.inCoopLobby || nexus.inNexusLobby || nexus.inNexusGame) {
        socket.sendCommand({ type: "nexus", command: "nexus promote host", data: { name } });
    }
}

// Format the current mute state or volume percentage
function formatVolumeStatus() {
    return getEffectiveMuteState().muted ? "🔇" : `🔉 ${Math.round(quizVolumeMaster.volume * 100)}%`;
}

// Return this script's version or look up a named installed script
function getRequestedVersion(context) {
    return context.args.length ? getScriptVersion(context.optionsText) : GM_info.script.version;
}

// Format the current social status in its full or abbreviated form
function getSocialStatusText(short = false) {
    return short ? socialStatusMap[socialTab.socialStatus.currentStatus] : socialTab.socialStatus.getSocialStatusInfo();
}

// Describe the configured default, fixed, or random playback speed
function formatPlaybackSpeed() {
    if (videoSpeed.length === 0) return "speed: default";
    if (videoSpeed.length === 1) return `speed: ${videoSpeed[0]}x`;
    return `speed: random ${videoSpeed[0]}x - ${videoSpeed[1]}x`;
}

// Send replies in sequence with an optional first delay and spacing
async function replyInSequence(context, lines, delay = 0, interval = 200) {
    for (const [index, line] of lines.entries()) {
        const wait = index === 0 ? delay : interval;
        if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
        context.reply(line);
    }
}

// Keep each roll's prepared team output together when commands overlap in one destination
function queueRollReplies(context, lines, interval) {
    const key = JSON.stringify(["roll replies", context.type, context.target]);
    return queueTaskByKey(key, () => replyInSequence(context, lines, interval, interval));
}

// Send paced room details or explain why the room cannot be found
function replyWithRoomDetails(context, room) {
    const lines = room ? [
        `${room._private ? "private" : "public"} room ${room.id}: ${room.settings.roomName}`,
        `host: ${room.host}, players: ${room._numberOfPlayers}, spectators: ${room._numberOfSpectators}`,
    ] : [Object.keys(roomBrowser.activeRooms).length ? "not found" : "room list unavailable"];
    return replyInSequence(context, lines, 100);
}

// Remote DM commands always use '/', independently of the personal command prefix
function parseIncomingDM(messageText, sender) {
    if (!commands || !messageText.trimStart().startsWith("/")) return;
    const context = createCommandContext(messageText, "dm", sender, "incomingDM", { prefix: "/", sender });
    const entry = incomingDMRouter.get(context.command);
    if (!entry || (entry.friendOnly && !socialTab.isFriend(sender))) return;
    return executeCommand(entry, context);
}

// Dispatch the fixed '/forceall' protocol through its own limited command set
function parseForceAll(messageText, type, sender) {
    if (!commands || (type !== "nexus" && isQuizOfTheDay())) return;
    if (!messageText.trimStart().startsWith("/")) return;
    const request = createCommandContext(messageText, type, undefined, "forceall", { prefix: "/", sender });
    if (request.command !== "forceall") return;
    const context = createCommandContext(request.argsText, type, undefined, "forceall", { prefix: "", sender });
    const exactEntry = forceAllRouter.get(request.optionsText);
    const entry = exactEntry || forceAllRouter.get(context.command);
    if (!entry || (!exactEntry && !entry.acceptsArguments)) return;
    return executeCommand(entry, context);
}

// Normalize case and whitespace so option labels match consistently
function normalizeVoteLabel(text) {
    return text.trim().toLowerCase().replace(/\s+/g, " ");
}

// Clear the poll options, ballots, label lookup, and channel
function resetChatPoll() {
    voteOptions = Object.create(null);
    votes = Object.create(null);
    voteLabels.clear();
    voteChannel = null;
}

// Create a poll and mark duplicate labels as requiring a numeric option ID
function startChatPoll(list, type) {
    resetChatPoll();
    voteChannel = type;
    list.forEach((label, index) => {
        const id = String(index + 1);
        voteOptions[id] = label;
        const normalized = normalizeVoteLabel(label);
        // Ambiguous labels require a numeric option ID
        voteLabels.set(normalized, voteLabels.has(normalized) ? null : id);
    });
}

// One valid vote per sender; invalid or ambiguous replacements keep the previous vote
function parseVote(messageText, sender, type) {
    if (voteChannel === null || type !== voteChannel || (type !== "nexus" && isQuizOfTheDay())) return;
    if (!messageText.trimStart().startsWith("/")) return;
    const context = createCommandContext(messageText, type, undefined, "vote", { prefix: "/", sender });
    if (context.command !== "vote") return;
    const option = normalizeVoteLabel(context.argsText);
    const id = Object.hasOwn(voteOptions, option) ? option : voteLabels.get(option);
    if (id) votes[sender] = id;
}

// Route exact remote tokens before personal commands, using the same policy for every chat event
function routeChatCommand(messageText, sender, type) {
    const context = createCommandContext(messageText, type, undefined, "chat", { prefix: "/", sender });
    if (context.command === "forceall") {
        parseForceAll(messageText, type, sender);
        return true;
    }
    if (context.command === "vote") {
        parseVote(messageText, sender, type);
        return true;
    }
    if (sender === selfName && messageText.trimStart().startsWith(commandPrefix)) {
        parseCommand(messageText, type);
        return true;
    }
    return false;
}

/**
 * Send a message
 * @param {String} content message text
 * @param {String} type dm, chat, teamchat, nexus
 * @param {String} target name of player you are sending to if dm
 * @param {Boolean} sys true if system message
 */
function sendMessage(content, type, target, sys) {
    if (content === null || content === undefined) return;
    content = String(content).trim();
    if (content === "") return;
    if (type === "dm") {
        setTimeout(() => { socket.sendCommand({ type: "social", command: "chat message", data: { target: target, message: content } }) }, 100);
    }
    else if (type === "chat") {
        if (sys) setTimeout(() => { gameChat.systemMessage(content) }, 1);
        else socket.sendCommand({ type: "lobby", command: "game chat message", data: { msg: content, teamMessage: false } });
    }
    else if (type === "teamchat") {
        if (sys) setTimeout(() => { gameChat.systemMessage(content) }, 1);
        else socket.sendCommand({ type: "lobby", command: "game chat message", data: { msg: content, teamMessage: true } });
    }
    else if (type === "nexus") {
        if (sys) setTimeout(() => { nexusCoopChat.displayServerMessage({ message: content }) }, 1);
        else socket.sendCommand({ type: "nexus", command: "coop chat message", data: { message: content } });
    }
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

// Identify the player's relationship in display priority order
function getPlayerRelationship(name) {
    if (name === selfName) return "self";
    if (socialTab.isFriend(name)) return "friend";
    if (socialTab.isBlocked(name)) return "blocked";
    return "";
}

// Use the winning enabled group before falling back to relationship colors
function getPlayerColor(name) {
    const group = customColors[customColorGroupIndex.get(name.toLowerCase())];
    if (group?.enabled) return group.color;
    switch (getPlayerRelationship(name)) {
        case "self": return selfColor;
        case "friend": return friendColor;
        case "blocked": return blockedColor;
        default: return "";
    }
}

// Reload name colors; later disabled groups fall back to relationship colors
function refreshHighlightColors() {
    const hfSettings = loadHighlightSettings();
    selfColor = hfSettings.smColorSelfColor;
    friendColor = hfSettings.smColorFriendColor;
    blockedColor = hfSettings.smColorBlockedColor;
    customColors = hfSettings.customColors;
    customColorGroupIndex = buildCustomColorGroupIndex(customColors);
}

// Show the current switch state or the reason the command is unavailable
function renderActiveToggle($element, enabled, unavailableReason, title = "") {
    const unavailable = Boolean(unavailableReason);
    $element.toggleClass("mcActiveButtonEnabled", Boolean(enabled) && !unavailable)
        .toggleClass("mcActiveButtonUnavailable", unavailable)
        .attr("title", unavailableReason ?? title + (enabled ? " (On)" : " (Off)"))
        .text(unavailable ? "—" : enabled ? "On" : "Off");
}

// Get auto throw status text
function getAutoThrowStatus() {
    if (!autoThrow.time.length) return "auto throw disabled";

    let action;
    if (autoThrow.text) {
        action = `auto throwing: ${autoThrow.text}`;
    }
    else if (autoThrow.multichoice) {
        action = `auto throwing multichoice item: ${autoThrow.multichoice}`;
    }
    else {
        return "auto throw disabled";
    }

    const seconds = autoThrow.time.map(time => time / 1000);
    if (seconds.length === 2) return `${action} after ${seconds[0]}-${seconds[1]} seconds`;
    if (seconds.length !== 1) return "auto throw disabled";
    const delay = seconds[0];
    if (delay === 0) return action;
    return `${action} after ${delay} second${delay === 1 ? "" : "s"}`;
}

// Get auto mute status text
function getAutoMuteStatus() {
    for (const [mode, action] of [["mute", "muting"], ["unmute", "unmuting"]]) {
        const seconds = autoMute[mode].map(time => time / 1000);
        if (seconds.length === 1) {
            const delay = seconds[0];
            return `auto ${action} after ${delay} second${delay === 1 ? "" : "s"}`;
        }
        if (seconds.length === 2) {
            return `auto ${action} after random # of seconds between ${seconds[0]} - ${seconds[1]}`;
        }
    }
    if (autoMute.toggle.length) {
        const seconds = autoMute.toggle.map(time => time / 1000).join(", ");
        return `auto mute toggle list set to ${seconds}`;
    }
    if (autoMute.randomMute !== null) {
        return `auto mute a random ${autoMute.randomMute / 1000} second interval`;
    }
    if (autoMute.randomUnmute !== null) {
        return `auto unmute a random ${autoMute.randomUnmute / 1000} second interval`;
    }
    return "auto mute system disabled";
}

// Apply a control value, save it, run follow-up checks, and refresh the UI
function applyCommandControl(name, value, context, message) {
    const control = commandControls[name];
    const unavailableReason = control.unavailableReason?.();
    if (unavailableReason) {
        sendSystemMessage(unavailableReason);
        refreshActiveRows(name, false);
        return;
    }
    control.set(value);
    applySettingsChanges();
    context.reply(typeof message === "function" ? message() : message ?? control.status(), true);
    control.afterChange?.();
    refreshActiveRows(name, context.source !== "ui");
}

// Read and validate timing input from an active-command control
function readTimeInputMs($input, limit = 2, options) {
    const value = $input.val().trim();
    return parseTimeListMs(value || "0", limit, options);
}

// === Chat command picker ===

// Find visible commands by their primary names and aliases, with exact matches first
function getCommandPickerEntries(query, type) {
    const isAvailable = entry => !entry.hiddenFromCommandLists
        && (commands || entry === voteCommand || entry.aliases[0] === "commands")
        && (!entry.pickerAvailable || entry.pickerAvailable(type));
    if (!query) {
        return ["autokey", "automute", "roll", "volume", "dropdown", "relog"]
            .map(name => commandRouter.get(name))
            .filter(isAvailable);
    }

    const exact = query === voteCommand.aliases[0] ? voteCommand : commandRouter.get(query);
    const names = [];
    const aliases = [];
    for (const entry of [...commandRegistry, voteCommand]) {
        if (entry === exact || !isAvailable(entry)) continue;
        if (entry.aliases[0].startsWith(query)) names.push(entry);
        else if (entry.aliases.some(alias => alias.startsWith(query))) aliases.push(entry);
    }
    if (exact && isAvailable(exact)) names.unshift(exact);
    return names.concat(aliases);
}

// Mount an anchored command list and usage preview for the two chat inputs
function setupCommandPicker() {
    const $picker = $(/*html*/`
        <div class="mcCommandPicker" hidden>
            <div class="mcCommandPickerBody">
                <div class="mcCommandPickerList"></div>
                <div class="mcCommandPickerDetail"></div>
            </div>
            <div class="mcCommandPickerKeys">
                <span>↑ ↓ Navigate</span><span>Tab Insert</span><span>Esc Close</span>
            </div>
        </div>
    `).appendTo(document.body);
    const $list = $picker.find(".mcCommandPickerList");
    const $detail = $picker.find(".mcCommandPickerDetail");
    let activeInput = null;
    let draft = "";
    let entries = [];
    let selected = 0;

    function close() {
        activeInput = null;
        $picker.prop("hidden", true);
    }

    function position() {
        if (!activeInput) return;
        const rect = activeInput.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return close();
        const margin = 8;
        const gap = 5;
        const width = Math.min(460, document.documentElement.clientWidth - margin * 2);
        const left = Math.max(margin, Math.min(rect.left, document.documentElement.clientWidth - width - margin));
        const above = rect.top - gap - margin;
        const below = window.innerHeight - rect.bottom - gap - margin;
        const openAbove = above >= 255 || above >= below;
        $picker.css({
            width,
            left,
            maxHeight: Math.min(320, Math.max(0, openAbove ? above : below)),
            top: openAbove ? "auto" : rect.bottom + gap,
            bottom: openAbove ? window.innerHeight - rect.top + gap : "auto"
        });
    }

    function insert(value) {
        const input = activeInput;
        input.value = value;
        input.focus();
        input.setSelectionRange(value.length, value.length);
        input.dispatchEvent(new Event("input", { bubbles: true }));
        close();
    }

    function select(index, scroll = false) {
        selected = index;
        const entry = entries[index];
        const prefix = entry.prefix ?? commandPrefix;
        const $rows = $list.children();
        const $row = $rows.removeClass("selected").eq(index).addClass("selected");
        const [firstUsage, ...moreUsage] = entry.usage || ["/" + entry.aliases[0]];
        $detail.empty();
        $("<code>", { text: prefix + firstUsage.slice(1) }).appendTo($detail);
        if (entry.description) $("<p>", { text: entry.description }).appendTo($detail);
        if (moreUsage.length) {
            const $more = $("<div>", { class: "mcCommandPickerMoreUsage" }).appendTo($detail);
            for (const form of moreUsage) {
                $("<code>", { text: prefix + form.slice(1) }).appendTo($more);
            }
        }
        $detail[0].scrollTop = 0;
        if (scroll) $row[0].scrollIntoView({ block: "nearest" });
    }

    function insertCommand(entry) {
        const needsSpace = entry.usage?.some(form => form.includes(" "));
        const prefix = entry.prefix ?? commandPrefix;
        insert(prefix + entry.aliases[0] + (needsSpace ? " " : ""));
    }

    function refresh(input, type) {
        const text = input.value.trimStart();
        if (!commandPickerEnabled || /\s/.test(text)) return close();
        const personal = text.startsWith(commandPrefix);
        const matchesVote = text.startsWith(voteCommand.prefix)
            && text.length > voteCommand.prefix.length
            && voteCommand.aliases[0].startsWith(text.slice(voteCommand.prefix.length).toLowerCase());
        if (!personal && !matchesVote) return close();
        activeInput = input;
        draft = input.value;
        entries = personal ? getCommandPickerEntries(text.slice(commandPrefix.length).toLowerCase(), type) : [];
        if (matchesVote && !entries.includes(voteCommand)) entries.unshift(voteCommand);
        $list.empty();
        if (!entries.length) {
            $("<div>", { class: "mcCommandPickerEmpty", text: "No matching commands" }).appendTo($list);
            $detail.empty().prop("hidden", true);
        } else {
            $detail.prop("hidden", false);
            entries.forEach((entry, index) => {
                const [name, shortcut] = entry.aliases;
                const prefix = entry.prefix ?? commandPrefix;
                const $row = $("<button>", { type: "button", class: "mcCommandPickerRow" }).appendTo($list);
                $("<code>", { text: prefix + name }).appendTo($row);
                if (shortcut) {
                    $("<small>", { text: prefix + shortcut }).appendTo($row);
                }
                $row.on("pointerover", event => {
                    if (event.originalEvent.pointerType === "mouse" && selected !== index) select(index);
                });
                $row.on("click", () => insertCommand(entry));
            });
            $list[0].scrollTop = 0;
            select(0);
        }
        position();
        if (activeInput) $picker.prop("hidden", false);
    }

    function handleKeydown(event) {
        if (activeInput !== event.currentTarget || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
        if (event.key === "Enter") {
            close();
            return;
        }
        if (event.key === "Escape") {
            close();
        } else if (entries.length && event.key === "Tab" && !event.shiftKey) {
            insertCommand(entries[selected]);
        } else if (entries.length && !event.shiftKey && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            const direction = event.key === "ArrowDown" ? 1 : -1;
            select((selected + direction + entries.length) % entries.length, true);
        } else {
            return;
        }
        event.preventDefault();
        event.stopImmediatePropagation();
    }

    // Keep the composer focused while using a row or example with the pointer
    $picker.on("pointerdown", "button", event => event.preventDefault());
    for (const [selector, type] of [["#gcInput", "chat"], ["#nexusCoopChatInput", "nexus"]]) {
        const input = document.querySelector(selector);
        input.addEventListener("input", event => {
            if (!event.isComposing) refresh(input, type);
        });
        input.addEventListener("compositionend", () => refresh(input, type));
        input.addEventListener("focus", () => refresh(input, type));
        input.addEventListener("blur", close);
        input.addEventListener("keydown", handleKeydown, true);
        // AMQ's /team and /all shortcuts can clear the field without an input event
        input.addEventListener("keyup", () => {
            if (activeInput === input && input.value !== draft) close();
        });
    }
    window.addEventListener("resize", position);
}


// List chat commands and voting without exposing incoming DM triggers
function getCommandBrowserEntries() {
    return [
        ...commandRegistry.filter(entry => !entry.hiddenFromCommandLists),
        voteCommand,
    ].sort((left, right) => left.aliases[0].localeCompare(right.aliases[0]));
}

// Search command names, aliases, and descriptions, with exact names ahead of text matches
function findDocumentedCommands(entries, query, category) {
    query = query.trim().toLowerCase();
    const prefixes = [...new Set([commandPrefix.toLowerCase(), "/"])].sort((left, right) => right.length - left.length);
    const prefix = prefixes.find(value => query.startsWith(value));
    if (prefix) query = query.slice(prefix.length).trimStart();
    const terms = query.split(/\s+/);

    const exact = [];
    const startsWith = [];
    const contains = [];
    for (const entry of entries) {
        if (category && category !== (entry.category || "Utilities")) continue;
        if (query && entry.aliases.includes(query)) {
            exact.push(entry);
        } else if (query && entry.aliases.some(alias => alias.startsWith(query))) {
            startsWith.push(entry);
        } else {
            const description = [entry.aliases.join(" "), entry.description].join(" ").toLowerCase();
            if (terms.every(term => description.includes(term))) contains.push(entry);
        }
    }
    return exact.concat(startsWith, contains);
}

// Build the searchable Commands tab and refresh command syntax when the prefix changes
function bindCommandBrowser() {
    const entries = getCommandBrowserEntries();
    const $search = $("#mcDocumentationSearch");
    const $category = $("#mcDocumentationCategory");
    const $list = $("#mcDocumentationResults");
    const $detail = $("#mcDocumentationDetail");
    const $command = $("#mcCommandName");
    const $copy = $("#mcCopyCommand");
    const icons = {
        "Anime lists": "list-alt",
        "Automation": "cogs",
        "Chat": "comments",
        "Nexus": "map",
        "Playback": "volume-up",
        "Room and quiz": "users",
        "Room settings": "sliders",
        "Utilities": "wrench",
    };
    let matches = [];
    let selected;
    let copyTimer;

    for (const category of [...new Set(entries.map(entry => entry.category || "Utilities"))].sort()) {
        $("<option>", { value: category, text: category }).appendTo($category);
    }

    function resetCopy() {
        clearTimeout(copyTimer);
        $copy.find("i").attr("class", "fa fa-clone");
    }

    $copy.on("click", async () => {
        const command = $command.text();
        try {
            await navigator.clipboard.writeText(command);
            if (command !== $command.text()) return;
            resetCopy();
            $copy.find("i").attr("class", "fa fa-check");
            copyTimer = setTimeout(resetCopy, 1400);
        } catch {
            if (command !== $command.text()) return;
            const selection = window.getSelection();
            const range = document.createRange();
            range.selectNodeContents($command[0]);
            selection.removeAllRanges();
            selection.addRange(range);
        }
    });

    function select(entry) {
        selected = entry;
        resetCopy();
        $list.children(".selected").removeClass("selected").prop("tabIndex", -1);
        $detail.empty();
        $("#mcCommandPanel").toggleClass("hide", !entry);
        if (!entry) return;

        const list = $list[0];
        const row = list.children[matches.indexOf(entry)];
        $(row).addClass("selected").prop("tabIndex", 0);
        if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
        else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) {
            list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
        }

        const prefix = entry.prefix ?? commandPrefix;
        const [name, ...aliases] = entry.aliases;
        const command = prefix + name;
        $command.text(command);
        $("<p>", { text: entry.description }).appendTo($detail);
        if (aliases.length) {
            const $aliases = $("<p>", { class: "mcDocumentationAliases", text: "Aliases" }).appendTo($detail);
            for (const alias of aliases) $("<code>", { text: prefix + alias }).appendTo($aliases);
        }

        $("<h5>", { text: "Usage" }).appendTo($detail);
        for (const usage of entry.usage || [command]) {
            const text = usage.replace(/^\/\S+/, () => command);
            $("<code>", { class: "mcDocumentationSyntax", text }).appendTo($detail);
        }
        if (entry.examples) {
            $("<h5>", { text: "Examples" }).appendTo($detail);
            const $examples = $("<div>", { class: "mcDocumentationExamples" }).appendTo($detail);
            for (const [args, explanation] of entry.examples) {
                $("<code>", { text: args ? command + " " + args : command }).appendTo($examples);
                $("<span>", { text: explanation }).appendTo($examples);
            }
        }
        $detail.scrollTop(0);
    }

    function render() {
        const category = $category.val();
        $("#mcCategoryIcon, #mcResultsIcon").attr("class", "fa fa-" + (icons[category] || "list"));
        $("#mcResultsTitle").text(category || "All commands");
        matches = findDocumentedCommands(entries, $search.val(), category);
        $list.empty().scrollTop(0);
        for (const entry of matches) {
            const prefix = entry.prefix ?? commandPrefix;
            const $row = $("<button>", { type: "button", class: "mcDocumentationRow", tabIndex: -1 }).appendTo($list);
            $("<code>", { text: prefix + entry.aliases[0] }).appendTo($row);
            $row.on("click", () => select(entry));
        }
        if (!matches.length) $("<p>", { text: "No matching commands." }).appendTo($list);
        select(matches.includes(selected) ? selected : matches[0]);
    }

    $search.on("input", () => {
        $category.val("");
        selected = undefined;
        render();
    });
    $category.on("change", render);
    $search.add($list).on("keydown", event => {
        if (!matches.length || (event.key !== "ArrowDown" && event.key !== "ArrowUp")) return;
        event.preventDefault();
        const offset = event.key === "ArrowDown" ? 1 : -1;
        const next = (matches.indexOf(selected) + offset + matches.length) % matches.length;
        select(matches[next]);
        if (event.currentTarget === $list[0]) $list[0].children[next].focus();
    });
    $("#mcSettingsModal").on("shown.bs.modal", render);
    $("#mcDocumentationContainer").on("refreshCommandBrowser", render);
    render();
}

// === Command window and tab controls ===

// Mount the Commands modal and initialize its tabs and gear-menu entry
function createCommandWindow() {
    const $modal = $(commandWindowTemplate()).appendTo("#gameContainer");
    $modal
        .on("click", "#mcTabContainer .tab[data-tab]", ({ currentTarget }) => switchTab(currentTarget.dataset.tab))
        .on("show.bs.modal", () => refreshActiveRows("noAfkKick", false))
        .on("shown.bs.modal", refreshReorderWindow)
        .on("hide.bs.modal", () => {
            hideHoverHelp($modal);
            $("#mcOrderContainer .open .dropdown-toggle").trigger("click");
            clearStoragePreview();
        });

    switchTab("mcDocumentation");
    bindCommandBrowser();
    buildActiveTab();
    buildHotkeyTab();
    buildAlertsTab();
    buildPersistTab();
    bindStorageTab();
    bindInfoTab();

    $("<li>", { id: "mcGearMenuCommands", class: "clickAble", text: "Commands" })
        .on("click", () => $modal.modal("show"))
        .insertBefore("#optionListSettings");
    setupReorderWindow();
    applyStyles();
}

// Show the selected tab and refresh controls that depend on current game or storage state
function switchTab(tabKey) {
    const $modal = $("#mcSettingsModal");
    const $tabs = $modal.find("#mcTabContainer .tab");
    if (tabKey !== "mcStorage" && $tabs.filter('.selected[data-tab="mcStorage"]').length) {
        clearStoragePreview();
    }

    const selected = `[data-tab="${tabKey}"]`;
    $tabs.removeClass("selected").filter(selected).addClass("selected");
    $modal.find(".tabSection").hide().filter(selected).show();

    if (tabKey === "mcDocumentation") $("#mcDocumentationContainer").triggerHandler("refreshCommandBrowser");
    if (tabKey === "mcActive") refreshActiveRows("noAfkKick", false);
    if (tabKey === "mcOrder") refreshReorderWindow();
    if (tabKey === "mcStorage") createLocalStorageList();
}

// Keep the modal markup together while its event bindings remain independently readable
function commandWindowTemplate() {
    return /*html*/`
        <div class="modal fade tab-modal" id="mcSettingsModal" tabindex="-1" role="dialog">
            <div class="modal-dialog" role="document" style="width: 800px">
                <div class="modal-content">
                    <div class="modal-header">
                        <div>
                            <button type="button" class="close" data-dismiss="modal">
                                <span aria-hidden="true">×</span>
                            </button>
                            <h4 class="modal-title">Mega Commands</h4>
                        </div>
                    </div>
                    <div id="mcTabContainer" class="tabContainer">
                        <button type="button" id="mcDocumentationTab" class="tab clickAble selected" data-tab="mcDocumentation">
                            <span class="h5">Commands</span>
                        </button>
                        <button type="button" id="mcActiveTab" class="tab clickAble" data-tab="mcActive">
                            <span class="h5">Active</span>
                        </button>
                        <button type="button" id="mcHotkeyTab" class="tab clickAble" data-tab="mcHotkey">
                            <span class="h5">Hotkey</span>
                        </button>
                        <button type="button" id="mcAlertsTab" class="tab clickAble" data-tab="mcAlerts">
                            <span class="h5">Alerts</span>
                        </button>
                        <button type="button" id="mcOrderTab" class="tab clickAble" data-tab="mcOrder">
                            <span class="h5">Order</span>
                        </button>
                        <button type="button" id="mcPersistTab" class="tab clickAble" data-tab="mcPersist">
                            <span class="h5">Persist</span>
                        </button>
                        <button type="button" id="mcStorageTab" class="tab clickAble" data-tab="mcStorage">
                            <span class="h5">Storage</span>
                        </button>
                        <button type="button" id="mcInfoTab" class="tab clickAble right" data-tab="mcInfo" title="Script info">
                            <span class="h5"><i class="fa fa-info-circle" aria-hidden="true"></i></span>
                        </button>
                    </div>
                    <div class="modal-body">
                        <div id="mcDocumentationContainer" class="tabSection" data-tab="mcDocumentation">
                            <div class="mcDocumentationToolbar">
                                <div>
                                    <i class="fa fa-search" aria-hidden="true"></i>
                                    <input type="search" id="mcDocumentationSearch" class="form-control input-sm" placeholder="Search commands, aliases, or descriptions" autocomplete="off">
                                </div>
                                <div>
                                    <i id="mcCategoryIcon" class="fa" aria-hidden="true"></i>
                                    <select id="mcDocumentationCategory" class="form-control input-sm">
                                        <option value="">All categories</option>
                                    </select>
                                    <i class="fa fa-caret-down" aria-hidden="true"></i>
                                </div>
                            </div>
                            <div class="mcDocumentationBrowser">
                                <div class="mcSettingsPanel">
                                    <h4><i id="mcResultsIcon" class="fa" aria-hidden="true"></i><span id="mcResultsTitle"></span></h4>
                                    <div id="mcDocumentationResults"></div>
                                </div>
                                <div class="mcSettingsPanel" id="mcCommandPanel">
                                    <h4>
                                        <i class="fa fa-terminal" aria-hidden="true"></i>
                                        <span id="mcCommandName"></span>
                                        <button type="button" id="mcCopyCommand" title="Copy command"><i class="fa fa-clone" aria-hidden="true"></i> Copy</button>
                                    </h4>
                                    <div id="mcDocumentationDetail"></div>
                                </div>
                            </div>
                        </div>
                        <div id="mcActiveContainer" class="tabSection mcSettingsColumns" data-tab="mcActive"></div>
                        <div id="mcHotkeyContainer" class="tabSection" data-tab="mcHotkey">
                            <div id="mcHotkeyGroups" class="mcSettingsColumns"></div>
                            <p class="mcSettingsHelp">Select a shortcut and press the new keys. Esc cancels recording. Delete or Backspace clears the shortcut.</p>
                        </div>
                        <div id="mcAlertsContainer" class="tabSection" data-tab="mcAlerts">
                            <div class="mcSettingsToolbar">
                                <span>Alert delivery</span>
                                <button type="button" id="mcAlertsResetButton" class="btn btn-default btn-sm" title="Restore the default alert settings">Reset to defaults</button>
                            </div>
                            <div class="mcSettingsPanel">
                                <table id="mcAlertsTable">
                                    <thead>
                                        <tr>
                                            <th scope="col"><span><i class="fa fa-fw fa-bell" aria-hidden="true"></i> Alert</span></th>
                                            <th scope="col">Popout</th>
                                            <th scope="col">Chat</th>
                                            <th scope="col">Console</th>
                                        </tr>
                                    </thead>
                                    <tbody></tbody>
                                </table>
                            </div>
                        </div>
                        <div id="mcOrderContainer" class="tabSection" data-tab="mcOrder">
                            <div class="mcSettingsColumns mcOrderEditors">
                                <div class="mcSettingsPanel">
                                    ${orderToolbarTemplate("mcOrderQuizBar", "Quiz bar", "music")}
                                    <ul id="mcOrderQuizBarList" class="mcOrderList"></ul>
                                    <div class="mcOrderPreview">
                                        Quiz bar preview
                                        <div id="mcOrderQuizBarPreview"></div>
                                    </div>
                                </div>
                                <div class="mcSettingsPanel">
                                    ${orderToolbarTemplate("mcOrderGearMenu", "Gear menu", "cog")}
                                    <ul id="mcOrderGearMenuList" class="mcOrderList"></ul>
                                </div>
                            </div>
                            <p class="mcSettingsHelp">Drag a row or focus its handle and use the ↑ and ↓ keys to reorder. New script buttons appear automatically.</p>
                        </div>
                        <div id="mcPersistContainer" class="tabSection" data-tab="mcPersist">
                            <div class="mcSettingsToolbar">
                                <p>Choose which settings to remember after reloading AMQ.</p>
                                <button type="button" id="mcPersistResetButton" class="btn btn-default btn-sm" title="Restore the default persistence preferences">Reset to defaults</button>
                            </div>
                            <div id="mcPersistOptions"></div>
                        </div>
                        <div id="mcStorageContainer" class="tabSection" data-tab="mcStorage">
                            <div class="mcSettingsToolbar">
                                <span id="mcStorageSummary"></span>
                                <div class="mcStorageActions">
                                    <button type="button" id="mcLocalStorageImportButton" class="btn btn-default btn-sm" title="Import local storage from a JSON backup"><i class="fa fa-upload" aria-hidden="true"></i> Import</button>
                                    <button type="button" id="mcLocalStorageExportButton" class="btn btn-primary btn-sm" title="Export local storage to a JSON backup"><i class="fa fa-download" aria-hidden="true"></i> Export</button>
                                    <button type="button" id="mcLocalStorageClearButton" class="btn btn-danger btn-sm">Clear all</button>
                                </div>
                            </div>
                            <input id="mcLocalStorageImportFile" type="file" accept=".json" hidden>
                            <div class="mcStorageBrowser">
                                <div class="mcSettingsPanel">
                                    <h4><i class="fa fa-fw fa-database" aria-hidden="true"></i> Local storage</h4>
                                    <div id="mcStorageList"></div>
                                </div>
                                <div id="mcStorageValue" class="mcSettingsPanel">
                                    <h4>
                                        <i class="fa fa-fw fa-file-code-o" aria-hidden="true"></i>
                                        <span id="mcStorageKey">Value</span>
                                        <small id="mcStorageSize"></small>
                                        <button type="button" id="mcStorageDelete" title="Delete this entry" hidden>
                                            <i class="fa fa-trash" aria-hidden="true"></i>
                                        </button>
                                    </h4>
                                    <div id="mcStorageHint">Select an entry to preview its value.</div>
                                    <div id="mcStorageConfirm" class="mcSettingsToolbar" hidden>
                                        <span>Delete this entry?</span>
                                        <div class="mcStorageActions">
                                            <button type="button" id="mcStorageCancel" class="btn btn-default btn-sm">Cancel</button>
                                            <button type="button" id="mcStorageConfirmDelete" class="btn btn-danger btn-sm">Delete</button>
                                        </div>
                                    </div>
                                    <pre id="mcStoragePreview" hidden></pre>
                                </div>
                            </div>
                        </div>
                        <div id="mcInfoContainer" class="tabSection" data-tab="mcInfo">
                            <div class="mcSettingsPanel mcInfoIdentity">
                                <i class="fa fa-terminal" aria-hidden="true"></i>
                                <div>
                                    <strong>Mega Commands</strong>
                                    <div>By kempanator · v${GM_info.script.version}</div>
                                </div>
                                <div class="mcInfoLinks">
                                    <a href="https://github.com/kempanator/amq-scripts/blob/main/amqMegaCommands.user.js" target="_blank" rel="noopener"><i class="fa fa-github" aria-hidden="true"></i> GitHub</a>
                                    <a href="https://github.com/kempanator/amq-scripts/raw/main/amqMegaCommands.user.js" target="_blank" rel="noopener"><i class="fa fa-download" aria-hidden="true"></i> Install</a>
                                </div>
                            </div>
                            <div class="mcSettingsColumns mcInfoColumns">
                                <div class="mcSettingsPanel">
                                    <h4><i class="fa fa-fw fa-cog" aria-hidden="true"></i> Configuration</h4>
                                    <div class="mcInfoFields">
                                        <label>Command prefix <input id="mcCommandPrefixInput" type="text" class="form-control input-sm" maxlength="2"></label>
                                        <label>MAL Client ID <input id="mcMalClientIdInput" type="text" class="form-control input-sm" placeholder="Client ID" autocomplete="off"></label>
                                    </div>
                                </div>
                                <div class="mcSettingsPanel mcInfoOptions">
                                    <h4><i class="fa fa-fw fa-sliders" aria-hidden="true"></i> Preferences</h4>
                                    <label data-content="Show command suggestions and usage when you type the command prefix in Game or Nexus chat.">
                                        Chat command picker
                                        <input type="checkbox" id="mcCommandPickerCheckbox">
                                    </label>
                                    <label data-content="Use the anime title dropdown while spectating a quiz.">
                                        Drop Down in Spectator
                                        <input type="checkbox" id="mcDropdownInSpecCheckbox">
                                    </label>
                                    <label data-content="Enable buttons in a player profile that are normally disabled.">
                                        All profile buttons
                                        <input type="checkbox" id="mcProfileButtonsCheckbox">
                                    </label>
                                    <label data-content="Open a direct message with yourself when you log in.">
                                        Open self DM
                                        <input type="checkbox" id="mcSelfDMCheckbox">
                                    </label>
                                </div>
                            </div>
                        </div>
                    </div>
                    <div class="modal-footer">
                        <button id="mcExitButton" class="btn btn-default" data-dismiss="modal">Exit</button>
                    </div>
                </div>
            </div>
        </div>
    `;
}

// Bind the Info tab to the command prefix, API client ID, and miscellaneous settings
function bindInfoTab() {
    addHoverHelp($(".mcInfoOptions label"), { container: "body" });

    $("#mcCommandPickerCheckbox").prop("checked", commandPickerEnabled).on("change", ({ currentTarget }) => {
        commandPickerEnabled = currentTarget.checked;
        saveSettings();
    });

    $("#mcCommandPrefixInput").val(commandPrefix).on("change", ({ currentTarget: input }) => {
        const prefix = input.value.trim();
        if (!validCommandPrefix(prefix)) {
            input.value = commandPrefix;
            sendSystemMessage("Use a command prefix of 1–2 non-whitespace characters.");
            return;
        }
        setCommandPrefix(prefix);
    });
    $("#mcMalClientIdInput").val(malClientId).on("change", ({ currentTarget }) => {
        malClientId = currentTarget.value.trim();
        saveSettings();
    });
    $("#mcDropdownInSpecCheckbox").prop("checked", dropdownInSpec).on("change", ({ currentTarget }) => {
        dropdownInSpec = currentTarget.checked;
        saveSettings();
        sendSystemMessage(`drop down in spec ${dropdownInSpec ? "enabled" : "disabled"}`);
    });
    $("#mcProfileButtonsCheckbox").prop("checked", enableAllProfileButtons).on("change", ({ currentTarget }) => {
        enableAllProfileButtons = currentTarget.checked;
        saveSettings();
        sendSystemMessage(`profile buttons ${enableAllProfileButtons ? "are now clickable" : "have default behavior"}`);
    });
    $("#mcSelfDMCheckbox").prop("checked", selfDM).on("change", ({ currentTarget }) => {
        selfDM = currentTarget.checked;
        saveSettings();
        sendSystemMessage(`open self dm on log in: ${selfDM ? "enabled" : "disabled"}`);
    });
}

// Show a checkbox for every setting supported by /persist
function buildPersistTab() {
    const $options = $("#mcPersistOptions");
    $options.html(Object.entries(commandPersist).map(([name, enabled]) => /*html*/`
        <label class="mcCheckboxOption">
            <input type="checkbox" id="mcPersist-${name}" name="${name}" ${enabled ? "checked" : ""}>
            ${name}
        </label>
    `).join(""));
    $options.on("change", "input", ({ currentTarget }) => {
        setCommandPersistence(currentTarget.name, currentTarget.checked);
    });
    $("#mcPersistResetButton").on("click", resetCommandPersistence);
}

// Save a persistence preference and keep its checkbox in sync with /persist
function setCommandPersistence(name, enabled) {
    commandPersist[name] = enabled;
    $(`#mcPersist-${name}`).prop("checked", enabled);
    saveSettings();
}

// Restore the default persistence preferences and refresh all checkboxes with one save
function resetCommandPersistence() {
    commandPersist = { ...storedSettingSchema.commandPersist.default };
    for (const input of document.querySelectorAll("#mcPersistOptions input")) {
        input.checked = commandPersist[input.name];
    }
    saveSettings();
}

// Keep storage import, export, deletion, and confirmation behavior in one place
function bindStorageTab() {
    $("#mcLocalStorageImportFile").on("change", async function () {
        const file = this.files?.[0];
        this.value = "";
        if (!file) return;
        try {
            const count = importLocalStorageEntries(JSON.parse(await file.text()));
            createLocalStorageList();
            messageDisplayer.displayMessage(`${count} item${count === 1 ? "" : "s"} loaded into local storage`);
        }
        catch (error) {
            console.error("Local storage import failed.", error);
            messageDisplayer.displayMessage("Upload Error: " + error.message);
        }
    });

    $("#mcLocalStorageImportButton").on("click", () => {
        $("#mcLocalStorageImportFile").click();
    });

    $("#mcLocalStorageExportButton").on("click", exportLocalStorage);

    $("#mcLocalStorageClearButton").on("click", () => {
        messageDisplayer.displayOption(
            "Confirm",
            "Clear AMQ local storage for all scripts?",
            "Clear",
            "Cancel",
            () => {
                localStorage.clear();
                messageDisplayer.displayMessage("All local storage cleared");
                createLocalStorageList();
            }
        );
    });

    $("#mcStorageList").on("click", ".mcStorageEntry", ({ currentTarget }) => {
        const wasSelected = currentTarget.classList.contains("selected");
        clearStoragePreview();
        if (wasSelected) return;

        const value = localStorage.getItem(currentTarget.value);
        if (value === null) {
            createLocalStorageList();
            return;
        }

        let preview = value;
        try { preview = JSON.stringify(JSON.parse(value), null, 2); }
        catch { /* Keep non-JSON values as plain text. */ }

        currentTarget.classList.add("selected");
        $("#mcStorageKey").text(currentTarget.value || "(empty key)");
        $("#mcStorageSize").text($(currentTarget).find(".mcStorageSize").text());
        $("#mcStorageHint").prop("hidden", true);
        $("#mcStoragePreview").text(preview).prop("hidden", false).scrollTop(0);
        $("#mcStorageDelete").prop("hidden", false);
    });
    $("#mcStorageDelete").on("click", () => {
        $("#mcStorageDelete").prop("hidden", true);
        $("#mcStorageConfirm").prop("hidden", false);
        $("#mcStorageCancel").trigger("focus");
    });
    $("#mcStorageCancel").on("click", () => {
        $("#mcStorageConfirm").prop("hidden", true);
        $("#mcStorageDelete").prop("hidden", false).trigger("focus");
    });
    $("#mcStorageConfirmDelete").on("click", () => {
        const selected = document.querySelector("#mcStorageList .selected");
        localStorage.removeItem(selected.value);
        createLocalStorageList();
    });
    $("#mcSettingsModal").on("show.bs.modal", () => {
        if ($("#mcStorageTab").hasClass("selected")) createLocalStorageList();
    });
}

// Keep storage sizes compact while retaining exact byte counts in tooltips
function formatStorageSize(bytes) {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

// List sorted keys and UTF-8 sizes without keeping a copy of each stored value
function createLocalStorageList() {
    clearStoragePreview();
    const $list = $("#mcStorageList").empty();
    const keys = Object.keys(localStorage).sort((a, b) => a.localeCompare(b));
    const encoder = new TextEncoder();
    let totalBytes = 0;
    for (const key of keys) {
        const bytes = encoder.encode(localStorage.getItem(key) ?? "").length;
        totalBytes += bytes;
        $("<button>", { type: "button", class: "mcStorageEntry", value: key }).append(
            $("<span>", { text: key || "(empty key)" }),
            $("<small>", { class: "mcStorageSize", text: formatStorageSize(bytes), title: bytes.toLocaleString() + " bytes" })
        ).appendTo($list);
    }
    $("#mcStorageValue").prop("hidden", !keys.length);
    if (!keys.length) $list.text("No stored entries.");
    $("#mcStorageSummary").text(`${keys.length} ${keys.length === 1 ? "entry" : "entries"} · ${formatStorageSize(totalBytes)}`)
        .attr("title", totalBytes.toLocaleString() + " bytes");
    $("#mcLocalStorageClearButton").prop("disabled", !keys.length);
}

// Discard the selected value and any pending deletion when switching keys or leaving Storage
function clearStoragePreview() {
    $("#mcStorageList .selected").removeClass("selected");
    $("#mcStorageKey").text("Value");
    $("#mcStorageSize, #mcStoragePreview").empty();
    $("#mcStoragePreview, #mcStorageDelete, #mcStorageConfirm").prop("hidden", true);
    $("#mcStorageHint").prop("hidden", false);
}

// Define the complete Active-tab layout and row order separately from command behavior
function activeTabTemplate() {
    return /*html*/`
        <div class="mcSettingsStack">
            <div class="mcSettingsPanel">
                <h4><i class="fa fa-fw fa-users" aria-hidden="true"></i> Lobby</h4>
                ${activeControlRow("autoReady", "Auto Ready")}
                ${activeControlRow("autoStart", "Auto Start", /*html*/`
                    <label class="mcActiveField" for="mcAutoStartDelayInput">
                        Delay (s)
                        <input id="mcAutoStartDelayInput" type="text" class="form-control input-sm">
                    </label>
                    <label class="mcActiveField" for="mcAutoStartRemainingInput">
                        Remaining starts
                        <input id="mcAutoStartRemainingInput" type="text" class="form-control input-sm" placeholder="∞">
                    </label>
                `)}
                ${activeControlRow("autoAcceptInvite", "Auto Accept Invite", /*html*/`
                    <label class="mcActiveField" for="mcAutoAcceptInviteSelect">
                        Accept from
                        <select id="mcAutoAcceptInviteSelect" class="form-control input-sm">
                            <option>friends</option>
                            <option>all</option>
                            <option>list</option>
                        </select>
                    </label>
                    <label class="mcActiveField mcActiveWideField" for="mcAutoAcceptInviteInput" hidden>
                        Player names
                        <input id="mcAutoAcceptInviteInput" type="text" class="form-control input-sm" placeholder="Separate names with commas">
                    </label>
                `)}
                ${activeControlRow("autoHost", "Auto Host", activePlayerField("mcAutoHostInput"))}
            </div>
            <div class="mcSettingsPanel">
                <h4><i class="fa fa-fw fa-volume-up" aria-hidden="true"></i> Playback</h4>
                ${activeControlRow("autoMute", "Auto Mute", /*html*/`
                    <label class="mcActiveField" for="mcAutoMuteSelect">
                        Mode
                        <select id="mcAutoMuteSelect" class="form-control input-sm">
                            <option>mute</option>
                            <option>unmute</option>
                            <option>toggle</option>
                            <option>random mute</option>
                            <option>random unmute</option>
                        </select>
                    </label>
                    <label class="mcActiveField" for="mcAutoMuteTimeInput">
                        Timing (s)
                        <input id="mcAutoMuteTimeInput" type="text" class="form-control input-sm" placeholder="0">
                    </label>
                `)}
                ${activeControlRow("muteSubmit", "Mute Submit")}
                ${activeControlRow("muteReplay", "Mute Replay")}
                ${activeControlRow("continueSample", "Continue Sample")}
                ${activeControlRow("loopVideo", "Loop Video")}
            </div>
            <div class="mcSettingsPanel">
                <h4><i class="fa fa-fw fa-sliders" aria-hidden="true"></i> Other</h4>
                ${activeControlRow("autoStatus", "Auto Status", /*html*/`
                    <label class="mcActiveField" for="mcAutoStatusSelect">
                        Status on login
                        <select id="mcAutoStatusSelect" class="form-control input-sm">
                            <option>do not disturb</option>
                            <option>away</option>
                            <option>invisible</option>
                        </select>
                    </label>
                `)}
                ${activeControlRow("noAfkKick", "No AFK Kick")}
                ${activeControlRow("animatedAvatars", "Animated Avatars")}
            </div>
        </div>
        <div class="mcSettingsPanel">
            <h4><i class="fa fa-fw fa-music" aria-hidden="true"></i> Quiz</h4>
            ${activeControlRow("autoKey", "Auto Key")}
            ${activeControlRow("autoThrow", "Auto Throw", /*html*/`
                <label class="mcActiveField" for="mcAutoThrowSelect">
                    Answer type
                    <select id="mcAutoThrowSelect" class="form-control input-sm">
                        <option value="text">Text</option>
                        <option value="multichoice">Multiple choice</option>
                    </select>
                </label>
                <label class="mcActiveField" for="mcAutoThrowTimeInput">
                    Delay (s)
                    <input id="mcAutoThrowTimeInput" type="text" class="form-control input-sm" placeholder="0">
                </label>
                <label class="mcActiveField mcActiveWideField" for="mcAutoThrowTextInput">
                    Answer
                    <input id="mcAutoThrowTextInput" type="text" class="form-control input-sm">
                </label>
            `)}
            ${activeControlRow("autoCopy", "Auto Copy", activePlayerField("mcAutoCopyInput"))}
            ${activeControlRow("coopPaste", "Co-op Paste")}
            ${activeControlRow("autoVoteSkip", "Auto Vote Skip", /*html*/`
                <label class="mcActiveField" for="mcAutoVoteSkipSelect">
                    Vote when
                    <select id="mcAutoVoteSkipSelect" class="form-control input-sm">
                        <option>time</option>
                        <option>correct</option>
                        <option>team valid</option>
                    </select>
                </label>
                <label class="mcActiveField" for="mcAutoVoteSkipTimeInput">
                    Delay (s)
                    <input id="mcAutoVoteSkipTimeInput" type="text" class="form-control input-sm" placeholder="0">
                </label>
            `)}
            ${activeControlRow("autoVoteLobby", "Auto Vote Lobby")}
            ${activeControlRow("autoPause", "Auto Pause")}
            ${activeControlRow("autoDownloadJson", "Auto Download JSON", /*html*/`
                <fieldset class="mcActiveChoices">
                    <legend>Download after</legend>
                    <label><input type="checkbox" name="mcAutoDownloadJsonMode" value="all" checked> All quizzes</label>
                    <label><input type="checkbox" name="mcAutoDownloadJsonMode" value="solo"> Solo</label>
                    <label><input type="checkbox" name="mcAutoDownloadJsonMode" value="ranked"> Ranked / Themed</label>
                    <label><input type="checkbox" name="mcAutoDownloadJsonMode" value="tour"> Tour rooms</label>
                </fieldset>
            `)}
            ${activeControlRow("printLoot", "Print Loot")}
            ${activeControlRow("dropdown", "Drop Down")}
        </div>
    `;
}

// Keep command details separate from the switch so opening an editor never toggles the command
function activeControlRow(name, title, fields = "") {
    const id = name === "dropdown" ? "mcDropDown" : "mc" + name[0].toUpperCase() + name.slice(1);
    return /*html*/`
        <div class="mcActiveRow" data-control="${name}">
            <div class="mcActiveHeader">
                <button type="button" class="mcActiveConfigure">
                    <span class="mcActiveTitle">${title}</span>
                    <small class="mcActiveSummary" hidden></small>
                </button>
                <button id="${id}Button" type="button" class="mcActiveButton"></button>
            </div>
            <div class="mcActiveOptions" hidden>
                <div class="mcActiveHelp"><span></span> <code></code></div>
                ${fields ? `<form class="mcActiveForm">
                    <div class="mcActiveFields">${fields}</div>
                    <button type="submit" class="mcActiveApply btn btn-primary btn-sm">Apply</button>
                    <div class="mcActiveError" role="alert" hidden></div>
                </form>` : ""}
            </div>
        </div>
    `;
}

// Render the player-name field shared by the Auto Copy and Auto Host controls
function activePlayerField(id) {
    return /*html*/`
        <label class="mcActiveField" for="${id}">
            Player name
            <input id="${id}" type="text" class="form-control input-sm">
        </label>
    `;
}

// Cache a row's inputs and bind its UI-only reading, rendering, and select-change behavior
function createActiveRowAdapter(name, $row) {
    switch (name) {
        case "autoStart":
            return createAutoStartAdapter($row);
        case "autoAcceptInvite":
            return createAutoAcceptInviteAdapter($row);
        case "autoStatus":
            return createAutoStatusAdapter($row);
        case "autoThrow":
            return createAutoThrowAdapter($row);
        case "autoCopy":
            return createPlayerInputAdapter($row, "#mcAutoCopyInput", () => autoCopy);
        case "autoHost":
            return createPlayerInputAdapter($row, "#mcAutoHostInput", () => autoHost);
        case "autoVoteSkip":
            return createAutoVoteSkipAdapter($row);
        case "autoMute":
            return createAutoMuteAdapter($row);
        case "autoDownloadJson":
            return createAutoDownloadJsonAdapter($row);
        default:
            return {};
    }
}

// Use the same delay and repeat-count validation as the Auto Start command
function createAutoStartAdapter($row) {
    const $delay = $row.find("#mcAutoStartDelayInput");
    const $remaining = $row.find("#mcAutoStartRemainingInput");
    return {
        invalid: "Use a nonnegative delay and a positive whole repeat count, or ∞.",
        summary() {
            const remaining = autoStart.remaining === null ? "Unlimited" : autoStart.remaining + " left";
            return autoStart.delay / 1000 + "s · " + remaining;
        },
        read(enabled) {
            if (enabled) return { delay: 0, remaining: 0 };
            return parseAutoStartOptions($delay.val(), $remaining.val(), 1);
        },
        render() {
            $delay.val(autoStart.delay / 1000);
            $remaining.val(autoStart.remaining || "∞");
        },
    };
}

// Keep the selected invite policy and its player-list input in sync
function createAutoAcceptInviteAdapter($row) {
    const $mode = $row.find("#mcAutoAcceptInviteSelect");
    const $players = $row.find("#mcAutoAcceptInviteInput");
    const $playerField = $players.closest(".mcActiveField");
    $mode.on("change", () => $playerField.prop("hidden", $mode.val() !== "list"));
    return {
        summary() {
            if (Array.isArray(autoAcceptInvite)) return autoAcceptInvite.join(", ");
            return autoAcceptInvite === "all" ? "Everyone" : "Friends only";
        },
        read(enabled) {
            if (enabled) return "";
            const option = $mode.val();
            if (option !== "list") return option;
            const list = $players.val().toLowerCase().split(/[, ]+/).filter(Boolean);
            if (list.length) return list;
        },
        render() {
            if (autoAcceptInvite === "all" || autoAcceptInvite === "friends") $mode.val(autoAcceptInvite);
            if (Array.isArray(autoAcceptInvite)) {
                $mode.val("list");
                $players.val(autoAcceptInvite.join(", "));
            }
            $playerField.prop("hidden", $mode.val() !== "list");
        },
    };
}

// Render social status choices using the saved command value
function createAutoStatusAdapter($row) {
    const $status = $row.find("#mcAutoStatusSelect");
    return {
        summary: () => autoStatus === "offline" ? "invisible" : autoStatus,
        read(enabled) {
            return enabled ? "" : $status.val();
        },
        render() {
            if (autoStatus === "do not disturb") {
                $status.val("do not disturb");
            }
            else if (autoStatus === "away") {
                $status.val("away");
            }
            else {
                $status.val("invisible");
            }
        },
    };
}

// Switch between text and multiple-choice answers without changing their validation
function createAutoThrowAdapter($row) {
    const $mode = $row.find("#mcAutoThrowSelect");
    const $time = $row.find("#mcAutoThrowTimeInput");
    const $answer = $row.find("#mcAutoThrowTextInput");
    $mode.on("change", () => {
        if ($mode.val() === "text") {
            $answer.attr("placeholder", "text");
        }
        else if ($mode.val() === "multichoice") {
            $answer.attr("placeholder", "option (1-4)");
        }
    });
    return {
        invalid: "Use one nonnegative time or an ordered pair, plus text or a choice from 1–4 or random.",
        summary() {
            const timing = autoThrow.time.map(time => time / 1000).join("–") + "s";
            const answer = autoThrow.text ?? "Choice " + autoThrow.multichoice;
            return timing + " · " + answer;
        },
        read(enabled) {
            if (enabled) return { time: [], text: null, multichoice: null };
            const text = $answer.val();
            if (!text) return;
            const time = readTimeInputMs($time);
            if (!time) return;
            if ($mode.val() === "text") return { time, text, multichoice: null };
            const multichoice = parseMultichoiceAnswer(text);
            if (multichoice !== undefined) return { time, text: null, multichoice };
        },
        render() {
            $mode.val(autoThrow.multichoice ? "multichoice" : "text");
            $time.val(autoThrow.time.map((x) => x / 1000).join("-"));
            const answer = autoThrow.multichoice || autoThrow.text || "";
            const placeholder = autoThrow.multichoice ? "option (1-4)" : "text";
            $answer.val(answer).attr("placeholder", placeholder);
        },
    };
}

// Show a delay input only when vote skipping is time based
function createAutoVoteSkipAdapter($row) {
    const $mode = $row.find("#mcAutoVoteSkipSelect");
    const $time = $row.find("#mcAutoVoteSkipTimeInput");
    const $timeField = $time.closest(".mcActiveField");
    $mode.on("change", () => $timeField.prop("hidden", $mode.val() !== "time"));
    return {
        invalid: "Use one nonnegative time or an ordered pair of times.",
        summary() {
            if (autoVoteSkip === "valid") return "Team valid answer";
            if (autoVoteSkip === "correct") return "Correct answer";
            return autoVoteSkip.map(time => time / 1000).join("–") + "s";
        },
        read(enabled) {
            if (enabled) return [];
            const option = $mode.val();
            if (option !== "time") {
                $time.val("");
                return getOptionByAlias(autoSkipAliases, option);
            }
            const times = readTimeInputMs($time);
            if (times && (times.length !== 2 || times[0] !== times[1])) return times;
        },
        render() {
            if (autoVoteSkip === "valid") {
                $mode.val("team valid");
            }
            else if (autoVoteSkip === "correct") {
                $mode.val("correct");
            }
            else if (Array.isArray(autoVoteSkip) && autoVoteSkip.length) {
                $mode.val("time");
                $time.val(autoVoteSkip.map((x) => x / 1000).join("-"));
            }
            $timeField.prop("hidden", $mode.val() !== "time");
        },
    };
}

// Keep each exclusive mute mode paired with its existing time-input syntax
function createAutoMuteAdapter($row) {
    const $mode = $row.find("#mcAutoMuteSelect");
    const $time = $row.find("#mcAutoMuteTimeInput");
    $mode.on("change", () => { configureAutoMuteTimeInput($time, $mode.val()); });

    function configuredMode() {
        for (const mode of ["mute", "unmute", "toggle"]) {
            if (!autoMute[mode].length) continue;
            const separator = mode === "toggle" ? ", " : "-";
            return { mode, time: autoMute[mode].map(time => time / 1000).join(separator) };
        }
        if (autoMute.randomMute !== null) return { mode: "random mute", time: autoMute.randomMute / 1000 };
        if (autoMute.randomUnmute !== null) return { mode: "random unmute", time: autoMute.randomUnmute / 1000 };
    }

    return {
        invalid: "Use nonnegative ordered times; toggle needs two distinct times, and random mode needs one positive duration.",
        summary() {
            const { mode, time } = configuredMode();
            return mode + " · " + time + "s";
        },
        read(enabled) {
            if (enabled) return parseAutoMuteOptions("mute", "");
            const mode = autoMuteUIOptions[$mode.val()];
            const timeText = $time.val().trim() || "0";
            return parseAutoMuteOptions(mode, timeText);
        },
        render() {
            const configured = configuredMode();
            if (!configured) {
                $time.val("");
                return;
            }
            const { mode, time } = configured;
            $mode.val(mode);
            $time.val(time);
            configureAutoMuteTimeInput($time, mode);
        },
    };
}

// Match the timing placeholder to the selected mute mode
function configureAutoMuteTimeInput($time, mode) {
    $time.attr("placeholder", mode === "toggle" ? "2, 4, 8" : "5");
}

// Share player-name input behavior while reading the current feature value at render time
function createPlayerInputAdapter($row, selector, getValue) {
    const $player = $row.find(selector);
    return {
        summary: getValue,
        read(enabled) {
            if (enabled) return "";
            const playerName = $player.val().toLowerCase();
            if (playerName) return playerName;
        },
        render() {
            $player.val(getValue());
        },
    };
}

// Keep all-quiz downloads mutually exclusive with the individual quiz filters
function createAutoDownloadJsonAdapter($row) {
    const $modes = $row.find('[name="mcAutoDownloadJsonMode"]');
    const labels = { all: "All quizzes", solo: "Solo", ranked: "Ranked / Themed", tour: "Tour rooms" };
    $modes.on("change", ({ currentTarget }) => {
        if (!currentTarget.checked) return;
        const selector = currentTarget.value === "all" ? ':not([value="all"])' : '[value="all"]';
        $modes.filter(selector).prop("checked", false);
    });
    return {
        invalid: "Select at least one quiz mode.",
        summary: () => autoDownloadJson.map(mode => labels[mode]).join(", "),
        read(enabled) {
            if (enabled) return [];
            const modes = $modes.filter(":checked").map((_, input) => input.value).get();
            if (modes.length) return modes;
        },
        render() {
            if (!autoDownloadJson.length) return;
            const modes = autoDownloadJson.includes("all") ? ["all"] : autoDownloadJson;
            $modes.each((_, input) => { input.checked = modes.includes(input.value); });
        },
    };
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

// Bind command switches and keep a single inline help or settings panel open at a time
function buildActiveTab() {
    activeCommandViews.clear();
    const $container = $("#mcActiveContainer").html(activeTabTemplate());
    const context = { source: "ui", reply: message => sendSystemMessage(message) };
    for (const row of $container.find(".mcActiveRow")) {
        const $row = $(row);
        const name = $row.attr("data-control");
        const control = commandControls[name];
        const entry = commandRegistry.find(entry => entry.controlName === name);
        const $button = $row.find(".mcActiveButton");
        const $configure = $row.find(".mcActiveConfigure");
        const $summary = $row.find(".mcActiveSummary");
        const $options = $row.find(".mcActiveOptions");
        const $form = $row.find(".mcActiveForm");
        const $apply = $form.find(".mcActiveApply");
        const $error = $form.find(".mcActiveError");
        const title = $row.find(".mcActiveTitle").text();
        const adapter = createActiveRowAdapter(name, $row);
        const $command = $options.find(".mcActiveHelp code").text((entry.prefix ?? commandPrefix) + entry.aliases[0]);
        activeCommandViews.set(name, { $button, $summary, $apply, $error, $command, entry, title, ...adapter });
        $options.find(".mcActiveHelp span").text(control.description || entry.description);

        function showOptions(open) {
            if (open) $container.find(".mcActiveOptions").prop("hidden", true);
            $options.prop("hidden", !open);
        }

        function applyOptions(value) {
            if (value === undefined) {
                showOptions(true);
                $error.text(adapter.invalid || "Check the input values.").prop("hidden", false);
                return;
            }
            $error.prop("hidden", true);
            applyCommandControl(name, value, context);
        }

        $configure.on("click", () => showOptions($options.prop("hidden")));
        $form.on("input change", () => $error.prop("hidden", true));
        $form.on("submit", event => {
            event.preventDefault();
            applyOptions(adapter.read(false));
        });
        $button.on("click", () => {
            const enabled = Boolean(control.enabled());
            applyOptions(adapter.read ? adapter.read(enabled) : !enabled);
        });
    }
    refreshActiveRows();
}

// Refresh cached views after state changes, preserving input drafts for UI-originated updates
function refreshActiveRows(name, renderInputs = true) {
    const names = name ? [name] : activeCommandViews.keys();
    for (const key of names) {
        const view = activeCommandViews.get(key);
        if (!view) continue;
        const control = commandControls[key];
        const enabled = Boolean(control.enabled());
        renderActiveToggle(view.$button, enabled, control.unavailableReason?.(), view.title);
        if (renderInputs) {
            view.render?.();
            view.$error?.prop("hidden", true);
        }
        if (view.summary) {
            const summary = enabled ? view.summary() : "";
            view.$summary.text(summary).prop("hidden", !summary);
        }
        view.$apply?.text(enabled ? "Apply" : "Enable");
    }
}

// Render the shared editors once and group their original rows without changing shortcut execution order
function buildHotkeyTab() {
    const tbody = document.createElement("tbody");
    hotkeyController.renderTable(tbody);
    const rows = new Map();
    for (const row of tbody.rows) {
        const button = row.querySelector(".hk-input");
        const action = button.dataset.hotkeyAction;
        const label = hotkeyActions[action].label;
        const clear = row.querySelector(".hk-clear");
        button.title = "Set shortcut for " + label;
        clear.title = "Clear shortcut for " + label;
        button.before(clear);
        rows.set(action, row);
    }

    function group(title, icon, actions) {
        const $panel = $("<div>", { class: "mcSettingsPanel" });
        $("<h4>").append($("<i>", { class: "fa fa-fw fa-" + icon, "aria-hidden": "true" }), title).appendTo($panel);
        const $body = $("<tbody>").appendTo($("<table>").appendTo($panel));
        for (const action of actions) $body.append(rows.get(action));
        return $panel;
    }

    const $left = $("<div>", { class: "mcSettingsStack" }).append(
        group("Lobby", "users", ["ready", "joinSpectate", "start"]),
        group("Other", "sliders", ["mcHelpWindow", "settingsWindow", "songHistoryWindow", "relog"])
    );
    const $quiz = group("Quiz", "music", [
        "focusDropdown", "focusChat", "autoKey", "dropdown", "voteSkip", "pause", "mute", "lobby", "leave", "rejoin"
    ]);
    $("#mcHotkeyGroups").empty().append($left, $quiz);
    updateSharedHotkeys();
}

// Show which other actions will run when multiple shortcuts share the same keys
function updateSharedHotkeys() {
    const groups = new Map();
    $("#mcHotkeyGroups .mcSharedHotkey").remove();
    for (const [action, binding] of Object.entries(hotkeyController.bindings)) {
        if (!binding.key) continue;
        const key = hotkeyController.formatBinding(binding);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(action);
    }
    for (const actions of groups.values()) {
        if (actions.length < 2) continue;
        for (const action of actions) {
            const others = actions.filter(other => other !== action).map(other => hotkeyActions[other].label);
            const row = hotkeyController.editors.get(action).button.closest("tr");
            $("<small>", { class: "mcSharedHotkey", text: "Also runs " + others.join(", ") }).appendTo(row.cells[0]);
        }
    }
}

// Keep each ordering switch beside its title and put the less frequent actions in a dropdown
function orderToolbarTemplate(prefix, title, icon) {
    return /*html*/`
        <div class="mcOrderToolbar">
            <h4><i class="fa fa-fw fa-${icon}" aria-hidden="true"></i> ${title}</h4>
            <label class="mcOrderToggle" title="Enable/disable custom order">
                <input type="checkbox" id="${prefix}Checkbox">
            </label>
            <div class="dropdown">
                <button type="button" class="dropdown-toggle" data-toggle="dropdown">
                    <i class="fa fa-ellipsis-h" aria-hidden="true"></i>
                </button>
                <div class="dropdown-menu dropdown-menu-right">
                    <button type="button" id="${prefix}RefreshButton" title="Find new items and reapply the current order"><i class="fa fa-fw fa-refresh" aria-hidden="true"></i> Refresh</button>
                    <button type="button" id="${prefix}ResetButton" title="Clear the saved order and restore the default order"><i class="fa fa-fw fa-undo" aria-hidden="true"></i> Reset to default</button>
                </div>
            </div>
        </div>
    `;
}

// Build the available alert checkboxes and bind them to the saved delivery settings
function buildAlertsTab() {
    const columns = { popout: "Popout", chat: "Chat", console: "Console" };
    const rows = [
        ["hiddenPlayers", "Hidden Players", "mcAlertHiddenPlayers", ["popout", "chat", "console"]],
        ["nameChange", "Name Change", "mcAlertNameChange", ["popout", "chat", "console"]],
        ["onlineFriends", "Online Friends", "mcAlertOnlineFriends", ["popout", "chat", "console"]],
        ["offlineFriends", "Offline Friends", "mcAlertOfflineFriends", ["popout", "chat", "console"]],
        ["serverStatus", "Server Status", "mcAlertServerStatus", ["popout", "chat", "console"]],
        ["donation", "Donation", "mcAlertDonation", ["chat", "console"]],
        ["rankedStarting", "Ranked Starting", "mcAlertRankedStarting", ["chat", "console"]],
        ["quizStart", "Quiz Start", "mcAlertQuizStart", ["console"]],
        ["quizEnd", "Quiz End", "mcAlertQuizEnd", ["console"]],
        ["chat", "Chat", "mcAlertChat", ["console"]],
        ["dm", "DM", "mcAlertDM", ["console"]],
        ["newVersion", "New Version", "mcAlertNewVersion", ["popout", "console"]],
    ];
    const markup = rows.map(([action, title, id, available]) => {
        const cells = Object.entries(columns).map(([delivery, suffix]) => {
            if (!available.includes(delivery)) return `<td class="mcAlertUnavailable">—</td>`;

            return /*html*/`
                <td>
                    <label>
                        <input type="checkbox" id="${id}${suffix}Checkbox" data-action="${action}" data-delivery="${delivery}">
                    </label>
                </td>
            `;
        });
        return `<tr><th scope="row">${title}</th>${cells.join("")}</tr>`;
    }).join("");

    $("#mcAlertsTable tbody").html(markup).on("change", "input", ({ currentTarget }) => {
        const { action, delivery } = currentTarget.dataset;
        alerts[action][delivery] = currentTarget.checked;
        saveSettings();
    });
    $("#mcAlertsResetButton").on("click", resetAlerts);
    updateAlertCheckboxes();
}

// Restore this script's alert defaults and sync the checkboxes
function resetAlerts() {
    alerts = structuredClone(storedSettingSchema.alerts.default);
    updateAlertCheckboxes();
    saveSettings();
}

// Sync the visible alert controls after a reset or a chat command
function updateAlertCheckboxes() {
    for (const checkbox of document.querySelectorAll("#mcAlertsTable input")) {
        const { action, delivery } = checkbox.dataset;
        checkbox.checked = alerts[action][delivery];
    }
}

// Keep the original short gear-menu names without replacing elements or their child controls
function shortenReorderMenuLabels(container) {
    const labels = { "Installed Userscripts": "Userscripts", "Blocked Players": "Blocked", "Change Password": "Password" };
    for (const item of container.children) {
        for (const node of item.childNodes) {
            if (node.nodeType !== Node.TEXT_NODE) continue;
            const text = node.textContent.trim();
            if (Object.hasOwn(labels, text)) node.textContent = node.textContent.replace(text, labels[text]);
        }
    }
}

// Derive a persistent identity from native attributes before falling back to an item's label
function reorderItemIdentity(element, name) {
    if (element.id) return name === "quizBar" ? element.id : `id:${element.id}`;
    for (const attribute of ["data-i18n", "data-target", "href", "onclick"]) {
        const value = element.getAttribute(attribute);
        if (value) return `${attribute}:${value.trim().replace(/\s+/g, " ")}`;
    }
    return `text:${element.textContent.trim().replace(/\s+/g, " ")}`;
}

// Read a script button's Bootstrap popover as plain text without displaying or inserting its content
function reorderPopoverLabel(element) {
    const popover = $(element).data("bs.popover");
    let content = popover ? popover.getContent() : element.getAttribute("data-content");
    if (typeof content === "string") {
        if (popover ? popover.options.html : element.getAttribute("data-html") === "true") {
            const template = document.createElement("template");
            template.innerHTML = content;
            content = template.content.textContent;
        }
    }
    else if (content instanceof Node) content = content.textContent;
    else if (content?.jquery) content = content.text();
    else content = "";
    return content.trim().replace(/\s+/g, " ");
}

// Name built-in quiz controls directly and use other scripts' popover text or their unchanged IDs
function reorderItemLabel(element, name) {
    if (name === "gearMenu") return element.textContent.trim().replace(/\s+/g, " ");
    const labels = { qpVolume: "Volume", qpQuality: "Video quality", qpSettings: "Room settings", qpSongHistory: "Song history" };
    return (Object.hasOwn(labels, element.id) ? labels[element.id] : undefined) || reorderPopoverLabel(element) || element.id || "Quiz option";
}

// Preserve new scripts' native insertion positions while custom ordering is disabled
function mergeReorderDefaults(defaults, current, enabled) {
    const result = [...defaults];
    current.forEach((key, index) => {
        if (result.includes(key)) return;
        const next = enabled ? undefined : current.slice(index + 1).find(candidate => result.includes(candidate));
        const previous = enabled ? undefined : current.slice(0, index).reverse().find(candidate => result.includes(candidate));
        if (next !== undefined) result.splice(result.indexOf(next), 0, key);
        else if (previous !== undefined) result.splice(result.indexOf(previous) + 1, 0, key);
        else result.push(key);
    });
    return result;
}

// Discover current direct children while retaining each item's original session order and identity
function collectReorderItems(name) {
    const editor = reorderEditors[name];
    const container = document.querySelector(editor.container);
    if (name === "gearMenu") shortenReorderMenuLabels(container);
    const elements = [...container.children].filter(element => {
        if (name === "quizBar") return element.classList.contains("qpOption");
        return element.tagName === "LI" && element.textContent.trim();
    });
    if (editor.reverse) elements.reverse();
    const reserved = new Set(elements.map(element => editor.keys.get(element)).filter(Boolean));
    const items = new Map();
    for (const element of elements) {
        let key = editor.keys.get(element);
        if (!key) {
            const base = reorderItemIdentity(element, name);
            key = base;
            for (let suffix = 2; reserved.has(key); suffix++) key = `${base}::${suffix}`;
            editor.keys.set(element, key);
            reserved.add(key);
        }
        const label = reorderItemLabel(element, name);
        const aliases = [element.id, label];
        if (name === "gearMenu") {
            if (element.getAttribute("data-target") === "#installedModal") {
                aliases.push("Installed Userscripts", "Userscripts");
            }
            if (element.getAttribute("data-i18n") === "menu_bar.menu.blocked_players") {
                aliases.push("Blocked Players", "Blocked");
            }
            if (element.getAttribute("data-i18n") === "menu_bar.menu.change_password") {
                aliases.push("Change Password", "Password");
            }
        }
        items.set(key, { element, label, aliases });
    }
    editor.defaults = mergeReorderDefaults(editor.defaults, [...items.keys()], reorder[name]);
    editor.items = items;
    if (name === "quizBar") {
        editor.layoutObserver.disconnect();
        editor.layoutObserver.observe(container);
        for (const element of elements) editor.layoutObserver.observe(element);
    }
}

// Migrate old display-name entries to stable keys while retaining absent scripts' saved positions
function normalizeReorderKeys(saved, items) {
    const keys = saved.map(value => {
        if (items.has(value)) return value;
        const matches = [...items].filter(([, item]) => item.aliases.includes(value));
        return matches.length === 1 ? matches[0][0] : value;
    });
    return [...new Set(keys.filter(key => key.trim()))];
}

// Resolve a saved preference against today's items and append newly discovered options
function currentReorderKeys(name) {
    const editor = reorderEditors[name];
    return [...new Set([...reorder[editor.setting].filter(key => editor.items.has(key)), ...editor.defaults.filter(key => editor.items.has(key))])];
}

// Observe external additions, removals, and renamed labels without watching the editor itself
function observeReorderEditor(name) {
    const editor = reorderEditors[name];
    editor.observer.observe(document.querySelector(editor.container), { childList: true, subtree: true, characterData: true, attributeFilter: ["data-content", "data-html"] });
}

// Clear any inline width that older scripts set on the quiz bar
function setupQuizBarSizing() {
    const container = document.getElementById("qpOptionContainer");
    const clearWidth = () => { if (container.style.width) container.style.removeProperty("width"); };
    clearWidth();
    new MutationObserver(clearWidth).observe(container, { attributeFilter: ["style"] });
}

// Keep the quality popup under its button after moves, visibility changes, and quiz-bar resizing
function positionReorderQualityMenu() {
    const container = document.querySelector(reorderEditors.quizBar.container);
    if (!container.clientWidth) return;
    const quality = document.getElementById("qpQuality");
    document.getElementById("qpQualityList").style.right = `${container.clientWidth - quality.offsetLeft - quality.offsetWidth + 3}px`;
}

// Move existing game nodes into their original slots, leaving dropdowns, overlays, and handlers intact
function applyReorderEditor(name) {
    const editor = reorderEditors[name];
    const container = document.querySelector(editor.container);
    const keys = reorder[name] ? currentReorderKeys(name) : editor.defaults.filter(key => editor.items.has(key));
    const ordered = keys.map(key => editor.items.get(key).element).filter(element => element.parentNode === container);
    if (editor.reverse) ordered.reverse();
    const members = new Set(ordered);
    const actual = [...container.children].filter(element => members.has(element));
    if (actual.every((element, index) => element === ordered[index])) {
        if (name === "quizBar") positionReorderQualityMenu();
        return;
    }
    editor.observer.disconnect();
    try {
        const slots = actual.map(element => {
            const slot = document.createComment("mc-order-slot");
            container.insertBefore(slot, element);
            return slot;
        });
        slots.forEach((slot, index) => slot.replaceWith(ordered[index]));
    }
    finally { observeReorderEditor(name); }
    if (name === "quizBar") positionReorderQualityMenu();
}

// Update row numbers and show the quiz bar in its effective left-to-right order
function updateReorderPositions(list) {
    const rows = [...list.children];
    rows.forEach((row, index) => {
        row.querySelector(".mcOrderPosition").textContent = index + 1;
    });
    const editor = reorderEditors.quizBar;
    if (list.id !== editor.listId) return;

    const keys = reorder.quizBar ? rows.map(row => row.dataset.orderKey) : editor.defaults.filter(key => editor.items.has(key));
    const icons = keys.map(key => {
        const item = editor.items.get(key);
        const slot = document.createElement("span");
        slot.title = item.label;
        const icon = createReorderQuizIcon(item.element);
        if (icon) slot.append(icon);
        else slot.textContent = item.label.slice(0, 2);
        return slot;
    });
    document.getElementById("mcOrderQuizBarPreview").replaceChildren(...icons);
}

// Copy a quiz option's actual icon into the editor without duplicating IDs or interactive behavior
function createReorderQuizIcon(element) {
    const source = element.querySelector("i, svg, img");
    if (!source) return null;
    const icon = source.cloneNode(true);
    for (const node of [icon, ...icon.querySelectorAll("*")]) {
        node.removeAttribute("id");
        node.removeAttribute("style");
        for (const attribute of [...node.attributes]) if (attribute.name.startsWith("on")) node.removeAttribute(attribute.name);
    }
    const wrapper = document.createElement("span");
    wrapper.className = "mcOrderIcon";
    wrapper.append(icon);
    return wrapper;
}

// Render one saved draft in the same direction as its actual quiz bar or gear menu
function renderReorderEditor(name) {
    const editor = reorderEditors[name];
    const list = document.getElementById(editor.listId);
    const rows = currentReorderKeys(name).map(key => {
        const item = editor.items.get(key);
        const row = document.createElement("li");
        row.className = "mcOrderItem";
        row.dataset.orderKey = key;
        row.draggable = true;
        const handle = document.createElement("button");
        handle.type = "button";
        handle.className = "mcOrderHandle";
        handle.title = "Move " + item.label + " by dragging or using the arrow keys";
        const position = document.createElement("span");
        position.className = "mcOrderPosition";
        const label = document.createElement("span");
        label.className = "mcOrderLabel";
        label.textContent = item.label;
        row.append(handle, position);
        if (name === "quizBar") {
            const icon = createReorderQuizIcon(item.element);
            if (icon) row.append(icon);
        }
        row.append(label);
        return row;
    });
    list.replaceChildren(...rows);
    updateReorderPositions(list);
    document.getElementById(editor.checkboxId).checked = reorder[name];
}

// Restore focus to the same item after a drag rebuilds the editor rows
function focusReorderRow(name, key) {
    const list = document.getElementById(reorderEditors[name].listId);
    [...list.children].find(row => row.dataset.orderKey === key)?.querySelector(".mcOrderHandle").focus({ preventScroll: true });
}

// Reconcile live items with saved preferences; defer rebuilding a list during an active drag
function refreshReorderWindow() {
    if (reorderDrag) { reorderRefreshPending = true; return; }
    reorderRefreshPending = false;
    let migrated = false;
    for (const [name, editor] of Object.entries(reorderEditors)) {
        editor.observer.disconnect();
        try {
            collectReorderItems(name);
            const keys = normalizeReorderKeys(reorder[editor.setting], editor.items);
            migrated ||= JSON.stringify(keys) !== JSON.stringify(reorder[editor.setting]);
            reorder[editor.setting] = keys;
            applyReorderEditor(name);
            renderReorderEditor(name);
        }
        finally { observeReorderEditor(name); }
    }
    if (migrated) saveSettings();
}

// Coalesce mutations from other scripts into one refresh after their DOM updates finish
function scheduleReorderRefresh() {
    if (reorderRefreshTimer !== null) return;
    reorderRefreshTimer = setTimeout(() => {
        reorderRefreshTimer = null;
        refreshReorderWindow();
    }, 0);
}

// Save edited visible rows without losing the slots reserved for temporarily absent script items
function commitReorderRows(name, focusKey) {
    const editor = reorderEditors[name];
    const visible = [...document.getElementById(editor.listId).children].map(row => row.dataset.orderKey);
    let index = 0;
    const present = new Set(visible);
    reorder[editor.setting] = [...reorder[editor.setting].map(key => present.has(key) ? visible[index++] : key), ...visible.slice(index)];
    reorder[editor.setting] = [...new Set(reorder[editor.setting])];
    saveSettings();
    if (reorderRefreshPending) refreshReorderWindow();
    else { applyReorderEditor(name); renderReorderEditor(name); }
    if (focusKey) focusReorderRow(name, focusKey);
}

// Finish a drop or restore the saved draft when a native drag is canceled
function finishReorderDrag(commit) {
    const drag = reorderDrag;
    if (!drag) return;
    reorderDrag = null;
    drag.row.classList.remove("mcOrderDragging");
    drag.row.style.removeProperty("pointer-events");
    if (commit) commitReorderRows(drag.name, drag.row.dataset.orderKey);
    else {
        if (reorderRefreshPending) refreshReorderWindow();
        else renderReorderEditor(drag.name);
        focusReorderRow(drag.name, drag.row.dataset.orderKey);
    }
}

// Bind one reorder editor's checkbox and toolbar controls
function bindReorderEditorControls(name) {
    const editor = reorderEditors[name];
    document.getElementById(editor.checkboxId).addEventListener("change", event => {
        reorder[name] = event.target.checked;
        saveSettings();
        refreshReorderWindow();
    });
    document.getElementById(editor.prefix + "ResetButton").addEventListener("click", () => {
        reorder[editor.setting] = [];
        saveSettings();
        refreshReorderWindow();
    });
    const refresh = document.getElementById(editor.prefix + "RefreshButton");
    refresh.addEventListener("click", refreshReorderWindow);
    const menu = refresh.closest(".dropdown");
    const toggle = menu.querySelector(".dropdown-toggle");
    menu.addEventListener("keydown", event => {
        if (event.key === "Escape" && menu.classList.contains("open")) {
            event.stopPropagation();
            toggle.click();
            toggle.focus();
        }
        else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            event.stopPropagation();
            if (!menu.classList.contains("open")) toggle.click();
            const items = [...menu.querySelectorAll(".dropdown-menu button")];
            const index = items.indexOf(event.target);
            const next = event.key === "ArrowDown" ? index + 1 : index <= 0 ? items.length - 1 : index - 1;
            items[next % items.length].focus();
        }
        else if (event.key === " ") event.stopPropagation();
    });
    bindReorderDragEvents(name, document.getElementById(editor.listId));
}

// Move rows with the focused handle or drag them into position
function bindReorderDragEvents(name, list) {
    list.addEventListener("keydown", event => {
        if (reorderDrag || !event.target.matches(".mcOrderHandle")) return;
        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
        event.preventDefault();
        const row = event.target.closest(".mcOrderItem");
        const up = event.key === "ArrowUp";
        const neighbor = up ? row.previousElementSibling : row.nextElementSibling;
        if (!neighbor) return;
        if (up) neighbor.before(row);
        else neighbor.after(row);
        commitReorderRows(name, row.dataset.orderKey);
    });
    list.addEventListener("dragstart", event => {
        const row = event.target.closest(".mcOrderItem");
        if (!row) { event.preventDefault(); return; }
        reorderDrag = { name, row };
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", row.dataset.orderKey);
        row.classList.add("mcOrderDragging");
        setTimeout(() => { if (reorderDrag?.row === row) row.style.pointerEvents = "none"; }, 0);
    });
    list.addEventListener("dragover", event => {
        if (reorderDrag?.name !== name) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        const row = event.target.closest(".mcOrderItem");
        const dragged = reorderDrag.row;
        const previous = dragged.previousElementSibling;
        if (row && row !== dragged) {
            const bounds = row.getBoundingClientRect();
            if (event.clientY < bounds.top + bounds.height / 2) row.before(dragged);
            else row.after(dragged);
        }
        else if (!row && event.clientY >= list.getBoundingClientRect().bottom - 12) list.append(dragged);
        if (dragged.previousElementSibling !== previous) updateReorderPositions(list);
    });
    list.addEventListener("drop", event => {
        if (reorderDrag?.name !== name) return;
        event.preventDefault();
        finishReorderDrag(true);
    });
    list.addEventListener("dragend", () => finishReorderDrag(false));
}

// Initialize both live reorder editors after adding this script's own gear-menu entry
function setupReorderWindow() {
    for (const [name, editor] of Object.entries(reorderEditors)) {
        editor.observer = new MutationObserver(scheduleReorderRefresh);
        if (name === "quizBar") editor.layoutObserver = new ResizeObserver(positionReorderQualityMenu);
        bindReorderEditorControls(name);
    }
    refreshReorderWindow();
}

// Return true if you are in a solo lobby or quiz
function isSoloMode() {
    return (lobby.inLobby && lobby.soloMode) || (quiz.inQuiz && quiz.soloMode) || (battleRoyal.inView && battleRoyal.soloMode);
}

// Return true if you are in jam mode
function isJamMode() {
    return (lobby.inLobby && lobby.settings.gameMode === "Jam") || (quiz.inQuiz && quiz.gameMode === "Jam");
}

// Return true if you are in a ranked lobby or quiz
function isRankedMode() {
    return (lobby.inLobby && lobby.settings.gameMode === "Ranked") || (quiz.inQuiz && quiz.gameMode === "Ranked");
}

// Return true if you are in a themed lobby or quiz
function isThemedMode() {
    return (lobby.inLobby && lobby.settings.gameMode === "Themed") || (quiz.inQuiz && quiz.gameMode === "Themed");
}

// Return true if you are in ranked or themed
function isQuizOfTheDay() {
    return isRankedMode() || isThemedMode();
}

// Return true if player is your friend
function isFriend(name) {
    if (!name) return false;
    name = name.toLowerCase();
    for (const friend of getAllFriends()) {
        if (friend.toLowerCase() === name) return true;
    }
    return false;
}

// Return true if player is in lobby or quiz (not spectating)
function isPlayer(name) {
    if (!name) return false;
    name = name.toLowerCase();
    if (lobby.inLobby) {
        for (const player of Object.values(lobby.players)) {
            if (player._name.toLowerCase() === name) return true;
        }
    }
    if (quiz.inQuiz) {
        for (const player of Object.values(quiz.players)) {
            if (player._name.toLowerCase() === name) return true;
        }
    }
    if (battleRoyal.inView) {
        for (const player of Object.values(battleRoyal.players)) {
            if (player._name.toLowerCase() === name) return true;
        }
    }
    if (!nexus.inNexusLobby && !nexus.inNexusGame) return false;
    const playerNames = Object.keys(nexusCoopChat.playerMap);
    if (!playerNames.length) return selfName.toLowerCase() === name;
    return playerNames.some(player => player.toLowerCase() === name);
}

// Return true if player is spectator
function isSpectator(name) {
    if (!name) return false;
    name = name.toLowerCase();
    for (const player of gameChat.spectators) {
        if (player.name.toLowerCase() === name) return true;
    }
    return false;
}

// Return true if player is in your room
function isInYourRoom(name) {
    return isPlayer(name) || isSpectator(name);
}

// Return true if you are in a room
function inRoom() {
    return lobby.inLobby || quiz.inQuiz || battleRoyal.inView || nexus.inNexusLobby || nexus.inNexusGame;
}

// Return array of names of all friends
function getAllFriends() {
    return Object.keys(socialTab.onlineFriends).concat(Object.keys(socialTab.offlineFriends));
}

// Return array of names of players in game
function getPlayerList() {
    if (lobby.inLobby) {
        return Object.values(lobby.players).map(p => p._name);
    }
    if (quiz.inQuiz) {
        return Object.values(quiz.players).map(p => p._name);
    }
    if (battleRoyal.inView) {
        return Object.values(battleRoyal.players).map(p => p._name);
    }
    if (nexus.inNexusLobby || nexus.inNexusGame) {
        if (Object.keys(nexusCoopChat.playerMap).length) {
            return Object.keys(nexusCoopChat.playerMap);
        }
        else return [selfName];
    }
    return [];
}

// Return array of names of spectators
function getSpectatorList() {
    return gameChat.spectators.map(p => p.name);
}

// Return array of names of players and spectators
function getEveryoneInRoom() {
    return getPlayerList().concat(getSpectatorList());
}

// Return object with team numbers as keys and list of player names as each value
function getTeamMap() {
    const teams = {};
    if (lobby.inLobby) {
        for (const player of Object.values(lobby.players)) {
            const teamNumber = player.lobbySlot.$TEAM_DISPLAY_TEXT.text();
            if (Number.isNaN(parseInt(teamNumber))) continue;
            if (!Object.hasOwn(teams, teamNumber)) teams[teamNumber] = [];
            teams[teamNumber].push(player._name);
        }
        return teams;
    }

    let players = [];
    if (quiz.inQuiz) players = Object.values(quiz.players);
    else if (battleRoyal.inView) players = Object.values(battleRoyal.players);
    for (const player of players) {
        const teamNumber = player.teamNumber;
        if (!Object.hasOwn(teams, teamNumber)) teams[teamNumber] = [];
        teams[teamNumber].push(player._name);
    }
    return teams;
}

// Input team number, return list of names of players on team
function getTeamList(team) {
    if (!Number.isInteger(team)) return [];
    if (lobby.inLobby) {
        return Object.values(lobby.players).filter(player => {
            const teamNumber = parseInt(player.lobbySlot.$TEAM_DISPLAY_TEXT.text());
            return teamNumber === team;
        }).map(player => player._name);
    }
    let players;
    if (quiz.inQuiz) players = Object.values(quiz.players);
    else if (battleRoyal.inView) players = Object.values(battleRoyal.players);
    else return [];
    return players.filter(player => player.teamNumber === team).map(player => player._name);
}

// Input player name, return their team number
function getTeamNumber(name) {
    if (lobby.inLobby) {
        for (const player of Object.values(lobby.players)) {
            if (player._name.toLowerCase() === name.toLowerCase()) {
                return parseInt(player.lobbySlot.$TEAM_DISPLAY_TEXT.text());
            }
        }
    }
    if (quiz.inQuiz) {
        for (const player of Object.values(quiz.players)) {
            if (player._name.toLowerCase() === name.toLowerCase()) {
                return player.teamNumber;
            }
        }
    }
    if (battleRoyal.inView) {
        for (const player of Object.values(battleRoyal.players)) {
            if (player._name.toLowerCase() === name.toLowerCase()) {
                return player.teamNumber;
            }
        }
    }
}

// Return a random player name in the room besides yourself
function getRandomOtherPlayer() {
    const list = getPlayerList().filter(p => p !== selfName);
    return list[Math.floor(Math.random() * list.length)];
}

// Return a random player name on your team besides yourself
function getRandomOtherTeammate() {
    const list = getTeamList(getTeamNumber(selfName)).filter(p => p !== selfName);
    return list[Math.floor(Math.random() * list.length)];
}

// Send a regular public message in game chat
function sendChatMessage(message, isTeamMessage) {
    socket.sendCommand({
        type: "lobby",
        command: "game chat message",
        data: { msg: String(message), teamMessage: Boolean(isTeamMessage) }
    });
}

// Send a client side message to game chat
function sendSystemMessage(message, message2) {
    setTimeout(() => {
        if (gameChat.open) {
            if (message2) {
                gameChat.systemMessage(String(message), String(message2));
            }
            else {
                gameChat.systemMessage(String(message));
            }
        }
        else if (nexus.inCoopLobby) {
            nexusCoopChat.displayServerMessage({ message: String(message) });
        }
    }, 0);
}

// Send a message in nexus chat
function sendNexusChatMessage(message) {
    socket.sendCommand({
        type: "nexus",
        command: "coop chat message",
        data: { message: String(message) }
    });
}

// Send a private message
function sendDM(target, message) {
    setTimeout(() => {
        socket.sendCommand({
            type: "social",
            command: "chat message",
            data: { target: target, message: String(message) }
        });
    }, 100);
}

// Show a standard popout message from the side of the screen
function popoutMessage(head, body) {
    const htmlBody = format(popoutMessages.STANDARD_TEMPLATE, escapeHtml(head), escapeHtml(body).replace(/\n/g, "<br>"));
    popoutMessages.displayPopoutMessage(htmlBody);
}

// === Room settings and navigation ===

// Reset gameplay settings without overwriting the current room name, privacy, or password
function createDefaultGameSettingsPatch() {
    const settings = JSON.parse(JSON.stringify(hostModal.DEFUALT_SETTINGS));
    delete settings.roomName;
    delete settings.privateRoom;
    delete settings.password;
    return settings;
}

// Apply a patch or update the current host form, then let AMQ validate and submit it
function changeGameSettings(update) {
    if (!lobby.inLobby || !lobby.isHost) return false;

    const current = hostModal.getSettings(true);
    let changes = update;
    if (typeof update === "function") {
        if (!current) {
            throw new Error("Current game settings are invalid; correct the form or reset defaults");
        }
        changes = update(JSON.parse(JSON.stringify(current)));
    }
    if (!changes) return true;

    const entries = Object.entries(changes);
    const countChanges = Object.hasOwn(changes, "numberOfSongs") && current?.numberOfSongs !== changes.numberOfSongs;
    const formChanges = entries.filter(([key, value]) =>
        JSON.stringify(current?.[key]) !== JSON.stringify(value)
        || (countChanges && (key === "songType" || key === "songSelection"))
    );
    if (!formChanges.length && entries.every(([key, value]) => JSON.stringify(lobby.settings[key]) === JSON.stringify(value))) {
        return true;
    }
    if (socket._disconnected) throw new Error("Can’t change room settings while disconnected from AMQ.");

    // Changing the song count adjusts distribution sliders, so apply it first
    if (countChanges) hostModal.updateSetting("numberOfSongs", changes.numberOfSongs);
    for (const [key, value] of formChanges) {
        if (key !== "numberOfSongs") hostModal.updateSetting(key, value);
    }
    lobby.changeGameSettings();
    return true;
}

// Input text, return name that matches the closest
function resolveRoomPlayerName(text) {
    const name = text.toLowerCase();
    const list = [];
    for (const player of getEveryoneInRoom()) {
        const lower = player.toLowerCase();
        if (lower === name) {
            return player;
        }
        else if (lower.includes(name)) {
            list.push(player);
        }
    }
    return list.length === 1 ? list[0] : text;
}

// Input text or id, return genre that matches the closest
function resolveGenre(text) {
    const result = resolveNameOrId(idTranslator.genreNames, text);
    return { genre: result.name || text, id: result.state === "resolved" ? result.id : null, state: result.state };
}

// Input text or id, return tag that matches the closest
function resolveTag(text) {
    const result = resolveNameOrId(idTranslator.tagNames, text);
    return { tag: result.name || text, id: result.state === "resolved" ? result.id : null, state: result.state };
}

// Input text, return script that matches the closest
function resolveScriptName(text) {
    text = text.toLowerCase().replace(/\s+/g, "");
    if (!text) return;
    const list = [];
    const $items = $("#installedListContainer h4");
    for (const item of $items) {
        const name = $(item).find(".name").text().toLowerCase().replace(/\s+/g, "");
        if (name.includes(text)) {
            const version = $(item).find(".version").text();
            const link = $(item).find(".link").attr("href");
            list.push({ name, version, link });
        }
    }
    if (list.length === 1) {
        return list[0];
    }
    //return list.length === 1 ? list[0] : text;
}

// Return string of checkbox statuses for anime lists
function getAnimeListStatusFlags() {
    let text = "";
    if (options.$INCLUDE_WATCHING_CHECKBOX.prop("checked")) {
        text += "W";
    }
    if (options.$INCLUDE_COMPLETED_CHECKBOX.prop("checked")) {
        text += "C";
    }
    if (options.$INCLUDE_ON_HOLD_CHECKBOX.prop("checked")) {
        text += "H";
    }
    if (options.$INCLUDE_DROPPED_CHECKBOX.prop("checked")) {
        text += "D";
    }
    if (options.$INCLUDE_PLANNING_CHECKBOX.prop("checked")) {
        text += "P";
    }
    return text;
}

// Check if all players are ready in lobby
function allPlayersReady() {
    return lobby.numberOfPlayersReady === Object.keys(lobby.players).length;
}

// Check conditions and ready up in lobby
function checkAutoReady() {
    if (autoReady && lobby.inLobby && !lobby.isReady && !lobby.isHost && !lobby.isSpectator && !isQuizOfTheDay()) {
        lobby.fireMainButtonEvent();
    }
}

// Route manual toggles and explicit Auto Pause requests to the current quiz
function requestQuizPause(paused) {
    if (quiz.cslActive) return quiz.cslControls.pause(paused);
    const shouldPause = paused ?? !quiz.pauseButton.pauseOn;
    socket.sendCommand({ type: "quiz", command: shouldPause ? "quiz pause" : "quiz unpause" });
    return true;
}

// Pause the quiz when a player leaves or disconnects
function checkAutoPause(change) {
    if (!autoPause || !quiz.inQuiz || quiz.pauseButton.pauseOn || change.kicked) return;
    const name = change.player.name;
    if (name === selfName) return;
    if (!quiz.isHost && change.newHost !== selfName) return;
    const mode = quiz.gameMode;
    if (
        mode === "Ranked"
        || mode === "Themed"
        || mode === "Jam"
        || mode === "event"
        || mode === "event-hosted"
    ) {
        return;
    }
    if (!requestQuizPause(true)) return;
    sendSystemMessage(`paused: ${name} ${change.disconnect ? "disconnected" : "left"}`);
}

// Check conditions and start game
function checkAutoStart() {
    clearTimeout(autoStartCheckTimer);
    const generation = autoStartGeneration;
    const check = setTimeout(() => {
        if (autoStartCheckTimer !== check || autoStartGeneration !== generation) return;
        autoStartCheckTimer = null;
        if (autoStart.remaining === 0 || !lobby.inLobby || !lobby.isHost) return cancelAutoStart();
        if (autoStart.delay) {
            if (autoStart.timerRunning) return;
            const roomId = lobby.gameId;
            sendSystemMessage(`Auto starting in ${autoStart.delay / 1000}s`);
            autoStart.timerRunning = true;
            const timer = setTimeout(() => {
                if (autoStart.timer !== timer || autoStartGeneration !== generation) return;
                autoStart.timer = null;
                autoStart.timerRunning = false;
                if (
                    autoStart.remaining === 0
                    || !lobby.inLobby
                    || !lobby.isHost
                    || lobby.gameId !== roomId
                ) {
                    return;
                }
                socket.sendCommand({ type: "lobby", command: "start game" });
                consumeAutoStart();
            }, autoStart.delay);
            autoStart.timer = timer;
        }
        else if (allPlayersReady()) {
            lobby.fireMainButtonEvent(true);
            consumeAutoStart();
        }
    }, 1);
    autoStartCheckTimer = check;
}

// Check conditions and switch between player and spectator
function checkAutoSwitch() {
    if (lobby.inLobby) {
        if (autoSwitch.mode === "player" && lobby.isSpectator) {
            if (autoSwitch.temp) {
                autoSwitch.mode = "";
                autoSwitch.temp = false;
                applySettingsChanges();
            }
            socket.sendCommand({ type: "lobby", command: "change to player" });
        }
        else if (autoSwitch.mode === "spectator" && !lobby.isSpectator) {
            if (autoSwitch.temp) {
                autoSwitch.mode = "";
                autoSwitch.temp = false;
                applySettingsChanges();
            }
            lobby.changeToSpectator(selfName);
        }
    }
}

// Check conditions and promote host
function checkAutoHost() {
    if (!autoHost || autoHost === selfName.toLowerCase()) return;
    if (
        !(lobby.inLobby && lobby.isHost)
        && !(nexus.inCoopLobby && nexusCoopChat.hostName === selfName)
    ) {
        return;
    }
    const name = autoHost === "*" ? getRandomOtherPlayer() : resolvePlayerNameCase(autoHost);
    if (name && name !== selfName && isInYourRoom(name)) transferRoomHost(name);
}

// Check conditions for auto accepting a game invite
function checkAutoInvite(name) {
    if (autoAcceptInvite === "all") return true;
    if (autoAcceptInvite === "friends" && socialTab.isFriend(name)) return true;
    if (Array.isArray(autoAcceptInvite) && autoAcceptInvite.includes(name.toLowerCase())) return true;
    return false;
}

// Join ranked, options: NOVICE, EXPERT  (themed is expert)
function joinRanked(type) {
    if (!type) return;
    const IDS = ranked.RANKED_STATE_IDS;
    if ([IDS.LOBBY, IDS.CHAMP_LOBBY, IDS.THEMED_LOBBY].includes(ranked.currentState)) {
        ranked.joinRankedLobby(ranked.RANKED_TYPE_IDS[type]);
    }
    else if ([IDS.RUNNING, IDS.CHAMP_RUNNING, IDS.THEMED_RUNNING].includes(ranked.currentState)) {
        ranked.joinRankedGame(ranked.RANKED_TYPE_IDS[type]);
    }
}

// Reenter the real lobby as a spectator so CSL can restore a returning participant
function getCslReconnectDestination(type) {
    if (quiz.isHost || isSoloMode()) {
        sendSystemMessage("Return to the lobby before reconnecting as the CSL host.");
        return;
    }
    return { type, id: lobby.gameId, password: hostModal.$passwordInput.val() };
}

// Input number of milliseconds of delay, leave and rejoin the room you were in
async function rejoinRoom(time) {
    if (
        !Number.isInteger(time)
        || time < 0
        || time > MAX_COMMAND_DELAY
    ) {
        throw new Error("invalid rejoin delay");
    }
    const previous = rejoinOperation;
    let destination = previous?.destination;
    if (!destination) {
        if (quiz.cslActive) destination = getCslReconnectDestination("quiz");
        else if (isSoloMode()) destination = { type: "solo" };
        else if (isQuizOfTheDay()) destination = { type: "ranked", rankedType: hostModal.$roomName.val().includes("Novice") ? "NOVICE" : "EXPERT" };
        else if (lobby.inLobby) destination = { type: "lobby", id: lobby.gameId, password: hostModal.$passwordInput.val(), spectator: lobby.isSpectator };
        else if (quiz.inQuiz || battleRoyal.inView) destination = { type: "quiz", password: hostModal.$passwordInput.val() };
        if (!destination) return;
    }
    cancelRejoin();
    const operation = { destination, departed: previous?.departed || false, expectedView: previous?.expectedView, timers: new Map() };
    rejoinOperation = operation;
    try {
        if (!await waitForRejoin(operation, 1)) return;
        if (!operation.departed) {
            if (destination.type === "quiz" && destination.id === undefined) {
                destination.inviteRequest ||= requestOwnGameInvite();
                const data = await destination.inviteRequest;
                if (rejoinOperation !== operation) return;
                destination.id = data.gameId;
            }
            const view = ["solo", "ranked"].includes(destination.type) ? "main" : "roomBrowser";
            operation.expectedView = view;
            runRejoinAction(operation, () => destination.type === "lobby" ? lobby.leave() : viewChanger.changeView(view));
            operation.departed = true;
        }
        if (!await waitForRejoin(operation, time)) return;
        if (destination.type === "solo") {
            runRejoinAction(operation, () => hostModal.displayHostSolo());
            if (!await waitForRejoin(operation, 100)) return;
            runRejoinAction(operation, () => roomBrowser.host());
        }
        else if (destination.type === "ranked") {
            runRejoinAction(operation, () => joinRanked(destination.rankedType));
        }
        else if (destination.type === "quiz" || destination.spectator) {
            runRejoinAction(operation, () => roomBrowser.fireSpectateGame(destination.id, destination.password));
        }
        else runRejoinAction(operation, () => roomBrowser.fireJoinLobby(destination.id, destination.password));
    }
    catch (error) {
        if (rejoinOperation === operation) throw error;
    }
    finally {
        if (rejoinOperation === operation) cancelRejoin();
    }
}

// Resolve a ranked division from the current room or the last native ranked entry action
function getRankedRelogDestinationType() {
    const roomName = lobby.inLobby ? lobby.settings.roomName : quiz.quizDescription?.roomName;
    const type = roomName?.trim().toLowerCase();
    if (type === "ranked novice" || type === "ranked expert") return type;
    if (rankedDivisionId === ranked.RANKED_TYPE_IDS.NOVICE) return "ranked novice";
    if (rankedDivisionId === ranked.RANKED_TYPE_IDS.EXPERT) return "ranked expert";
}

// Log out, log in, and rejoin the room you were in
async function relog() {
    cancelRejoin();
    cancelAutoStart();
    let destination = {};
    if (quiz.cslActive) {
        destination = getCslReconnectDestination("multiplayer");
        if (!destination) return;
    }
    else if (isSoloMode()) {
        const rejoin = quiz.inQuiz || (battleRoyal.inView && !battleRoyal.isSpectator);
        destination = { type: "solo", rejoin, settings: hostModal.getSettings(true) };
    }
    else if (isRankedMode()) {
        if (quiz.inQuiz && !quiz.isSpectator) {
            destination = { rejoin: true };
        }
        else {
            const type = getRankedRelogDestinationType();
            if (!type) {
                sendSystemMessage("Could not determine the ranked division for relog.");
                return;
            }
            destination = { type };
        }
    }
    else if (isThemedMode()) {
        destination = { type: "themed", rejoin: quiz.inQuiz && !quiz.isSpectator };
    }
    else if (isJamMode()) {
        destination = { type: "jam" };
    }
    else if (lobby.inLobby) {
        destination = {
            type: "multiplayer",
            id: lobby.gameId,
            password: hostModal.$passwordInput.val(),
            joinAsPlayer: !lobby.isSpectator,
        };
    }
    else if (quiz.inQuiz || battleRoyal.inView) {
        const spectator = battleRoyal.inView ? battleRoyal.isSpectator : quiz.isSpectator;
        if (spectator) {
            const invite = await requestOwnGameInvite();
            destination = {
                type: "multiplayer",
                id: invite.gameId,
                password: hostModal.$passwordInput.val(),
            };
        }
        else {
            destination = { rejoin: true };
        }
    }
    else if (nexus.inNexusLobby) {
        destination.type = "nexus solo";
        if (nexus.inCoopLobby) {
            destination.type = "nexus coop";
            if (Object.keys(nexusCoopChat.playerMap).length > 1) {
                destination.id = parseBoundedInteger($("#ncdwPartySetupLobbyIdText").text(), 1);
            }
        }
    }
    else if (nexus.inNexusGame) {
        destination = { type: "nexus coop", rejoin: true };
    }

    const savedDestination = decodeSavedAutoJoinRoom({ ...destination, temp: true, autoLogIn: true });
    if (!savedDestination) {
        sendSystemMessage("Could not save this room for relog.");
        return;
    }
    const previousDestination = autoJoinRoom;
    autoJoinRoom = savedDestination;
    if (!saveSettings()) {
        autoJoinRoom = previousDestination;
        sendSystemMessage("Could not save the relog destination. Check the console for details.");
        return;
    }
    unsafeWindow.onbeforeunload = null;
    setTimeout(() => { unsafeWindow.location = "/?forceLogin=True"; }, 1);
}

// Input name, return correct case sensitive name of player
function resolvePlayerNameCase(name) {
    if (!name) return "";
    const nameLowerCase = name.toLowerCase();
    if (inRoom()) {
        for (const player of getEveryoneInRoom()) {
            if (nameLowerCase === player.toLowerCase()) {
                return player;
            }
        }
    }
    for (const player of getAllFriends()) {
        if (nameLowerCase === player.toLowerCase()) {
            return player;
        }
    }
    for (const player of Object.keys(socialTab.allPlayerList._playerEntries)) {
        if (nameLowerCase === player.toLowerCase()) {
            return player;
        }
    }
    return name;
}

// Get current time string in HH:MM:SS format
function getTimeStamp() {
    return new Date().toLocaleTimeString().split(" ")[0];
}

// Return list of every auto function that is enabled
function getEnabledAutomationSummaries() {
    return Object.keys(commandSettings).filter(name => name.startsWith("auto") || name === "coopPaste").map(getSettingSummary).filter(Boolean);
}

// Get the version of any script that uses joseph's script info
function getScriptVersion(input) {
    input = input.replace(/\s+/g, "").toLowerCase();
    if (/^(ess|elodie'?s?stylescript)$/.test(input)) {
        const style = getComputedStyle(document.documentElement);
        const essVersion = style.getPropertyValue("--elodieStyleScriptVersion");
        if (essVersion) return essVersion;
        if (style.getPropertyValue("--accentColor")) return "10.?";
        if (style.getPropertyValue("--bg")) return "< 10";
    }
    const $items = $("#installedListContainer h4");
    for (const item of $items) {
        const $item = $(item);
        const scriptName = $item.find(".name").text().replace(/\s+/g, "").toLowerCase();
        if (input === scriptName) {
            const scriptVersion = $item.find(".version").text();
            return scriptVersion || "installed, unknown version";
        }
    }
    return "not found";
}

// Return random integer between a and b, both inclusive
function randomIntInc(a, b) {
    if (a === undefined) return NaN;
    if (b === undefined) return a;
    return Math.floor(Math.random() * (b - a + 1)) + a;
}

// Return random item from an array
function randomItem(array) {
    return array[Math.floor(Math.random() * array.length)];
}

// Calculate a math expression
function calc(input) {
    if (/^[0-9.+\-*/() ]+$/.test(input)) {
        try { return eval(input) }
        catch { return "ERROR" }
    }
    else return "ERROR";
}

// Wrap Spine avatars once, keeping AMQ's normal behavior when animations are enabled
function setupAvatarAnimations() {
    originalSpineUpdate = SpineApp.prototype.update;
    originalSpineRender = SpineApp.prototype.render;

    SpineApp.prototype.update = function (canvas, delta) {
        if (animatedAvatars) return originalSpineUpdate.call(this, canvas, delta);
    };

    SpineApp.prototype.render = function (canvas) {
        avatarApps.add(this);
        if (!animatedAvatars) return redrawStaticAvatar(this);
        return originalSpineRender.call(this, canvas);
    };

    const originalSetAnimation = SpineApp.prototype.setAnimation;
    SpineApp.prototype.setAnimation = function (...args) {
        if (!animatedAvatars && this.animationState) this.animationState.clearTrack(0);
        const result = originalSetAnimation.apply(this, args);
        if (!animatedAvatars) redrawStaticAvatar(this);
        return result;
    };

    const originalUpdatePose = SpineAnimation.prototype.updatePose;
    SpineAnimation.prototype.updatePose = function (poseId) {
        if (animatedAvatars) return originalUpdatePose.call(this, poseId);
        this.poseId = poseId;
        this.transitionFinishedHandler = null;
        this.$container.removeClass("fadeOut");
        this.spineApp.startAnimationQueue = [];
        this.spineApp.setAnimation(this.getPoseName(poseId), true);
    };

    const originalPlay = SpineAnimation.prototype.play;
    SpineAnimation.prototype.play = function (...args) {
        const result = originalPlay.apply(this, args);
        if (!animatedAvatars && this.buildStarted) redrawStaticAvatar(this.spineApp);
        return result;
    };

    for (const method of ["updateSizes", "showOptionElement", "hideOptionElement"]) {
        const original = SpineAnimation.prototype[method];
        SpineAnimation.prototype[method] = function (...args) {
            const result = original.apply(this, args);
            if (!animatedAvatars && this.buildStarted) redrawStaticAvatar(this.spineApp);
            return result;
        };
    }

    const originalDestroy = SpineAnimation.prototype.destroy;
    SpineAnimation.prototype.destroy = function (...args) {
        avatarApps.delete(this.spineApp);
        return originalDestroy.apply(this, args);
    };
}

// Render the final pose once, leaving loading and AMQ-paused avatars to their native lifecycle
function redrawStaticAvatar(app) {
    if (!app.animationState || app.paused) return;
    avatarApps.add(app);
    const queuedPose = app.animationState.getCurrent(0)?.next;
    if (queuedPose) {
        app.animationState.clearTrack(0);
        app.animationState.setAnimation(0, queuedPose.animation.name, queuedPose.loop);
    }
    originalSpineUpdate.call(app, app.canvas, 0);
    originalSpineRender.call(app, app.canvas);
    app.canvas.stopLoop();
}

// Resume only active avatars and discard elapsed frozen time before restarting their loops
function applyAvatarAnimationPreference() {
    for (const app of avatarApps) {
        if (app.paused) continue;
        if (animatedAvatars) {
            app.canvas.time.update();
            app.canvas.startLoop();
        } else {
            redrawStaticAvatar(app);
        }
    }
}

// Recognize empty no-op overrides of the AFK timer methods
function isEmptyFunction(method) {
    const source = Function.prototype.toString.call(method).replace(/\s+/g, "");
    return /^(?:\(\)=>|function(?:[\w$]+)?\(\))\{\}$/.test(source);
}

// Check the prototype as well as the instance, where our own wrappers can shadow it
function hasExternalAfkOverride(method) {
    return isEmptyFunction(AfkKicker.prototype[method]) || isEmptyFunction(afkKicker[method]);
}

// Give the other script control of AFK handling for the rest of this page session
function getNoAfkKickUnavailableReason() {
    if (!noAfkKickUnavailable) {
        const logoutOverridden = hasExternalAfkOverride("setupAfkTimeout");
        const hostOverridden = hasExternalAfkOverride("setupHostTimeout");
        if (!logoutOverridden && !hostOverridden) return;

        noAfkKickUnavailable = true;
        const timersWereSuppressed = noAfkKick && Boolean(releaseNoAfkKickHooks);
        releaseNoAfkKickHooks?.();
        releaseNoAfkKickHooks = undefined;
        clearAfkKickTimers(logoutOverridden, hostOverridden);

        if (timersWereSuppressed) {
            if (!logoutOverridden) afkKicker.setupAfkTimeout();
            if (!hostOverridden && lobby.inLobby && lobby.isHost) afkKicker.setupHostTimeout();
        }
    }
    return "Another script is overriding AMQ's AFK timers. Disable it to use No AFK Kick.";
}

// Wrap the client AFK timers when both are available so protection can be toggled
function setupNoAfkKick() {
    if (getNoAfkKickUnavailableReason()) return;

    const afkTimeoutDescriptor = Object.getOwnPropertyDescriptor(afkKicker, "setupAfkTimeout");
    const hostTimeoutDescriptor = Object.getOwnPropertyDescriptor(afkKicker, "setupHostTimeout");
    const originalSetupAfkTimeout = afkKicker.setupAfkTimeout;
    function setupAfkTimeout(...args) {
        if (noAfkKick) return;
        return originalSetupAfkTimeout.apply(this, args);
    }

    const originalSetupHostTimeout = afkKicker.setupHostTimeout;
    function setupHostTimeout(...args) {
        if (noAfkKick) return;
        return originalSetupHostTimeout.apply(this, args);
    }
    afkKicker.setupAfkTimeout = setupAfkTimeout;
    afkKicker.setupHostTimeout = setupHostTimeout;
    releaseNoAfkKickHooks = () => {
        if (afkKicker.setupAfkTimeout === setupAfkTimeout) {
            if (afkTimeoutDescriptor) Object.defineProperty(afkKicker, "setupAfkTimeout", afkTimeoutDescriptor);
            else delete afkKicker.setupAfkTimeout;
        }
        if (afkKicker.setupHostTimeout === setupHostTimeout) {
            if (hostTimeoutDescriptor) Object.defineProperty(afkKicker, "setupHostTimeout", hostTimeoutDescriptor);
            else delete afkKicker.setupHostTimeout;
        }
    };
    applyNoAfkKick();
}

// Clear the selected timers and stop a matching warning countdown through AMQ's confirm handler
function clearAfkKickTimers(logout, host) {
    if (logout) {
        // AMQ owns this timer; Tampermonkey's clearTimeout only cancels userscript timers
        unsafeWindow.clearTimeout(afkKicker.afkWarningTimeout);
        afkKicker.afkWarningTimeout = null;
    }
    if (host) afkKicker.clearHostTimeout();
    if ((logout && document.querySelector("#afkLogoutWarningTime"))
        || (host && document.querySelector("#afkHostWarningTime"))) {
        Swal.clickConfirm();
    }
}

// Apply the No AFK Kick toggle to both native timers
function applyNoAfkKick() {
    if (noAfkKick) return clearAfkKickTimers(true, true);
    afkKicker.setupAfkTimeout();
    if (lobby.inLobby && lobby.isHost) {
        afkKicker.setupHostTimeout();
    }
}

// Match only anime answer inputs registered with AMQ's shared autocomplete
function isAnimeDropdown(instance) {
    return autoCompleteController.$inputList.some($input => $input[0] === instance.input);
}

// Install avatar, AFK, navigation, autocomplete, and replay hooks before client setup
function installHooks() {
    setupNoAfkKick();
    setupAvatarAnimations();

    // Override changeView function for auto ready
    const oldChangeView = ViewChanger.prototype.changeView;
    ViewChanger.prototype.changeView = function () {
        handleRoomNavigation(arguments[0]);
        const result = oldChangeView.apply(this, arguments);
        if (arguments[0] === "lobby") {
            queueMicrotask(() => {
                if (!lobby.inLobby) return;
                checkAutoReady();
                checkAutoStart();
            });
        }
        return result;
    };

    // Apply the dropdown preference across AMQ game modes
    const evaluateAutocomplete = AmqAwesomeplete.prototype.evaluate;
    AmqAwesomeplete.prototype.evaluate = function () {
        if (!dropdown && isAnimeDropdown(this)) {
            this.hide();
            return;
        }
        return evaluateAutocomplete.call(this);
    };
    // Already-created inputs have their original evaluator bound to the input event
    const openAutocomplete = AmqAwesomeplete.prototype.open;
    AmqAwesomeplete.prototype.open = function () {
        if (!dropdown && isAnimeDropdown(this)) return;
        return openAutocomplete.call(this);
    };

    // Resume the current sample after extra guess time, or restart it when continuation is disabled
    QuizVideoController.prototype.replayVideo = function () {
        const player = this.getCurrentPlayer();
        continueSample ? player.unpauseVideo() : player.replayVideo();
        player.removeTinyVideoScale?.();
        player.removeBlurVideo?.();
        player.show();
    };
}

// Hide player names and avatars in lobby
function lobbyHidePlayers() {
    $(".lobbyAvatarPlayerOptions").addClass("hide");
    for (const player of Object.values(lobby.players)) {
        if (player._name !== selfName && !player.hidden) {
            player.hidden = true;
            player.textColor = player.lobbySlot.$NAME_CONTAINER.css("color");
            player.lobbySlot.$IS_HOST_CONTAINER.addClass("hide");
            player.lobbySlot.avatarIconDisplayHandler.$container.addClass("hide");
            player.lobbySlot.$NAME_CONTAINER.css("color", "inherit").text("player");
            player.lobbySlot.$LEVEL_CONTAINER.text("");
        }
    }
}

// Unhide player names and avatars in lobby
function lobbyUnhidePlayers() {
    $(".lobbyAvatarPlayerOptions").removeClass("hide");
    for (const player of Object.values(lobby.players)) {
        if (player._name !== selfName) {
            player.hidden = false;
            if (player._host) player.lobbySlot.$IS_HOST_CONTAINER.removeClass("hide");
            player.lobbySlot.avatarIconDisplayHandler.$container.removeClass("hide");
            player.lobbySlot.$NAME_CONTAINER.css("color", player.textColor).text(player._name);
            player.lobbySlot.$LEVEL_CONTAINER.text(player.level);
        }
    }
}

// Hide player names and avatars in quiz
function quizHidePlayers() {
    for (const player of Object.values(quiz.players)) {
        if (!player.isSelf && !player.hidden) {
            player.hidden = true;
            player.textColor = player.avatarSlot.$nameContainer.css("color");
            player.avatarSlot.$avatarImageContainer.addClass("hide");
            player.avatarSlot.$backgroundContainer.addClass("hide");
            player.avatarSlot.$nameContainer.css("color", "inherit").text("player");
            player.avatarSlot.$pointContainer.css("color", "inherit");
            player.avatarSlot.$bottomContainer.removeClass("clickAble").off("click");
            player.avatarSlot.$bottomContainer.find(".qpAvatarLevelBar").addClass("hide");
        }
    }
    for (const entry of Object.values(quiz.scoreboard.playerEntries)) {
        if (!entry.isSelf && !entry.hidden) {
            entry.hidden = true;
            entry.name = entry.$scoreBoardEntryTextContainer.find(".qpsPlayerName").text();
            entry.textColor = entry.$scoreBoardEntryTextContainer.find(".qpsPlayerName").css("color");
            entry.textShadow = entry.$scoreBoardEntryTextContainer.find(".qpsPlayerName").css("text-shadow");
            entry.$scoreBoardEntryTextContainer.find(".qpsPlayerName").css({ "color": "inherit", "text-shadow": "inherit" }).text("player");
        }
    }
}

// Unhide player names and avatars in quiz
function quizUnhidePlayers() {
    for (const player of Object.values(quiz.players)) {
        if (!player.isSelf) {
            player.hidden = false;
            player.avatarSlot.$avatarImageContainer.removeClass("hide");
            player.avatarSlot.$backgroundContainer.removeClass("hide");
            player.avatarSlot.$nameContainer.css("color", player.textColor).text(player._name);
            player.avatarSlot.$pointContainer.css("color", player.textColor);
            player.avatarSlot.$bottomContainer.find(".qpAvatarLevelBar").removeClass("hide");
        }
    }
    for (const entry of Object.values(quiz.scoreboard.playerEntries)) {
        if (!entry.isSelf) {
            entry.hidden = false;
            entry.$scoreBoardEntryTextContainer.find(".qpsPlayerName").css({ "color": entry.textColor, "text-shadow": entry.textShadow }).text(entry.name);
        }
    }
}

// Remove anilist
function removeAnilist() {
    return queueTaskByKey("anime list transaction", () => clearAnimeListProviders(["a"]));
}

// Remove myaniemlist
function removeMyanimelist() {
    return queueTaskByKey("anime list transaction", () => clearAnimeListProviders(["m"]));
}

// Remove kitsu
function removeKitsu() {
    return queueTaskByKey("anime list transaction", () => clearAnimeListProviders(["k"]));
}

// Remove animeoshi
function removeAnimeoshi() {
    return queueTaskByKey("anime list transaction", () => clearAnimeListProviders(["o"]));
}

// Remove all lists
function removeAllLists() {
    return queueTaskByKey("anime list transaction", () => clearAnimeListProviders(Object.keys(animeListProviders)));
}

// Set the status of the Anime Lists checkbox and send the command to the server
function setStatusCheckbox($checkbox, commandName, status) {
    if ($checkbox.prop("checked") !== status) {
        $checkbox.prop("checked", status);
        socket.sendCommand({
            type: "settings",
            command: "update use list entry " + commandName,
            data: { on: status }
        });
    }
}

// Set the status of all checkboxes in Anime Lists
function setAllStatusCheckboxes(watching, completed, hold, dropped, planning) {
    setStatusCheckbox(options.$INCLUDE_WATCHING_CHECKBOX, "watching", watching);
    setStatusCheckbox(options.$INCLUDE_COMPLETED_CHECKBOX, "completed", completed);
    setStatusCheckbox(options.$INCLUDE_ON_HOLD_CHECKBOX, "on hold", hold);
    setStatusCheckbox(options.$INCLUDE_DROPPED_CHECKBOX, "dropped", dropped);
    setStatusCheckbox(options.$INCLUDE_PLANNING_CHECKBOX, "planning", planning);
}

// Input array of genre ids, return anime that satisfies all genres
function findAnimeMatchingAllGenres(inputGenres) {
    for (const anime of Object.keys(dqMap)) {
        if (inputGenres.every((genre) => dqMap[anime].genre.includes(genre))) {
            return anime;
        }
    }
    return null;
}

// Input array of genre ids, return anime with highest overlap
function findAnimeWithMostMatchingGenres(inputGenres) {
    if (!inputGenres.length) return null;
    let best = null;
    for (const anime of Object.keys(dqMap)) {
        const matchCount = inputGenres.filter((genre) => dqMap[anime].genre.includes(genre)).length;
        if (matchCount === 0) continue;
        // Keep first anime in dqMap order when matchCount ties
        if (!best || matchCount > best.matchCount) {
            best = { anime, matchCount };
        }
    }
    return best ? best.anime : null;
}

// Change quiz settings to only get a specific anime
function matchSettingsToAnime(anime, numSongs) {
    if (lobby.inLobby && lobby.isHost && dqMap.hasOwnProperty(anime)) {
        return changeGameSettings(settings => {
            const data = dqMap[anime];
            if (!numSongs) numSongs = settings.numberOfSongs;
            settings.songSelection.standardValue = 1;
            settings.songSelection.advancedValue = { random: numSongs, unwatched: 0, watched: 0 };
            settings.songType.advancedValue = { openings: 0, endings: 0, inserts: 0, random: 20 };
            settings.songType.standardValue = { openings: true, endings: true, inserts: true };
            settings.vintage.advancedValueList = [];
            settings.vintage.standardValue = { seasons: data.seasons, years: data.years };
            settings.genre = data.genre.map(id => ({ id, state: 1 }));
            settings.tags = data.tags ? data.tags.map(id => ({ id, state: 1 })) : [];
            return { songSelection: settings.songSelection, songType: settings.songType, vintage: settings.vintage, genre: settings.genre, tags: settings.tags };
        });
    }
}

// Change quiz settings to only get a specific type of song
// Type options: OP ED IN
function matchSettingsToType(type, numSongs) {
    if (!dqTypeMap.hasOwnProperty(type)) return;
    const anime = dqTypeMap[type];
    if (!lobby.inLobby || !lobby.isHost) return;
    if (!dqMap.hasOwnProperty(anime)) return;
    return changeGameSettings(settings => {
        const data = dqMap[anime];
        if (!numSongs) numSongs = settings.numberOfSongs;
        settings.songSelection.standardValue = 1;
        settings.songSelection.advancedValue = { random: numSongs, unwatched: 0, watched: 0 };
        settings.songType.standardValue = { openings: type === "OP", endings: type === "ED", inserts: type === "IN" };
        settings.songType.advancedValue = { openings: 0, endings: 0, inserts: 0, random: numSongs };
        settings.vintage.advancedValueList = [];
        settings.vintage.standardValue = { seasons: data.seasons, years: data.years };
        settings.genre = data.genre.map(id => ({ id, state: 1 }));
        settings.tags = data.tags ? data.tags.map(id => ({ id, state: 1 })) : [];
        return { songSelection: settings.songSelection, songType: settings.songType, vintage: settings.vintage, genre: settings.genre, tags: settings.tags };
    });
}

// === External anime-list requests ===

// Request AniList data with typed variables, a timeout, and HTTP/GraphQL error reporting
async function requestAniList(query, variables) {
    const controller = new AbortController();
    const timeout = setTimeout(() => { controller.abort(); }, 15000);
    try {
        const response = await fetch("https://graphql.anilist.co", {
            method: "POST",
            headers: { "Content-Type": "application/json", "Accept": "application/json" },
            body: JSON.stringify({ query, variables }),
            signal: controller.signal,
        });
        const failure = `AniList request failed${response.ok ? "" : ` (${response.status})`}`;
        let result;
        try { result = await response.json(); }
        catch { throw new Error(response.ok ? "AniList returned invalid JSON" : failure); }
        const errors = result?.errors;
        if (!response.ok || errors?.length) {
            const message = Array.isArray(errors) ? errors.map(error => error?.message).filter(message => typeof message === "string").join("; ") : "";
            throw new Error(message ? `${failure}: ${message}` : failure);
        }
        if ((errors !== undefined && !Array.isArray(errors)) || !result?.data || typeof result.data !== "object" || Array.isArray(result.data)) {
            throw new Error("AniList returned invalid response data");
        }
        return result.data;
    }
    catch (error) {
        if (controller.signal.aborted) throw new Error("AniList request timed out");
        throw error;
    }
    finally { clearTimeout(timeout); }
}

// Fetch anime details while preserving a null result for a missing media record
async function getAnimeFromAnilistId(id) {
    const query = `
        query AnimeDetails($id: Int!) {
            Media(id: $id, type: ANIME) {
                title {
                    romaji
                    english
                }
                season
                seasonYear
                genres
                tags {
                    id
                    name
                }
            }
        }
    `;
    const data = await requestAniList(query, { id });
    if (data.Media !== null && (!data.Media || typeof data.Media !== "object" || Array.isArray(data.Media))) {
        throw new Error("AniList returned invalid anime data");
    }
    return data.Media;
}

// Collect every status/custom list and return each anime once in its original entry shape
async function getAnilistAnimeList(username) {
    const query = `
        query UserAnimeList($username: String!) {
            MediaListCollection(userName: $username, type: ANIME) {
                lists {
                    entries {
                        media {
                            id
                            title {
                                romaji
                                english
                            }
                        }
                        status
                    }
                }
            }
        }
    `;
    const data = await requestAniList(query, { username });
    if (!Array.isArray(data.MediaListCollection?.lists)) {
        throw new Error("AniList returned invalid anime list data");
    }
    const entries = new Map();
    for (const list of data.MediaListCollection.lists) {
        if (!Array.isArray(list?.entries)) throw new Error("AniList returned invalid anime list entries");
        for (const entry of list.entries) {
            if (
                !Number.isInteger(entry?.media?.id)
                || entry.media.id < 1
            ) {
                throw new Error("AniList returned an invalid anime list entry");
            }
            if (!entries.has(entry.media.id)) entries.set(entry.media.id, entry);
        }
    }
    return [...entries.values()];
}

// Request one MAL page and reject HTTP, API, JSON, or pagination-shape failures
function requestMyAnimeList(url, clientId) {
    return new Promise((resolve, reject) => {
        GM_xmlhttpRequest({
            method: "GET",
            url,
            headers: { "Accept": "application/json", "X-MAL-CLIENT-ID": clientId },
            timeout: 15000,
            onload: (response) => {
                try {
                    const success = response.status >= 200 && response.status < 300;
                    const failure = `MyAnimeList request failed (${response.status})`;
                    let result;
                    try { result = JSON.parse(response.response); }
                    catch { throw new Error(success ? "MyAnimeList returned invalid JSON" : failure); }
                    if (!success || result?.error) {
                        const message = typeof result?.message === "string" ? result.message : typeof result?.error === "string" ? result.error : "";
                        throw new Error(message ? `${failure}: ${message}` : failure);
                    }
                    const paging = result?.paging;
                    if (!Array.isArray(result?.data) || !paging || typeof paging !== "object" || Array.isArray(paging)
                        || (paging.next != null && typeof paging.next !== "string")) {
                        throw new Error("MyAnimeList returned invalid anime list data");
                    }
                    resolve(result);
                }
                catch (error) { reject(error); }
            },
            onerror: () => reject(new Error("MyAnimeList request failed")),
            ontimeout: () => reject(new Error("MyAnimeList request timed out")),
            onabort: () => reject(new Error("MyAnimeList request aborted")),
        });
    });
}

// Fetch all MAL pages with one client ID, deduplicating anime and rejecting repeated page URLs
async function getMALAnimeList(username) {
    const clientId = malClientId;
    if (!clientId) throw new Error("mal client id is not set");
    const url = new URL(`https://api.myanimelist.net/v2/users/${encodeURIComponent(username)}/animelist`);
    url.search = new URLSearchParams({ offset: "0", limit: "1000", nsfw: "true" });
    let nextPage = url.href;
    const pages = new Set();
    const entries = new Map();
    while (nextPage) {
        if (pages.has(nextPage)) throw new Error("MyAnimeList returned a repeated page URL");
        pages.add(nextPage);
        const result = await requestMyAnimeList(nextPage, clientId);
        for (const entry of result.data) {
            if (
                !Number.isInteger(entry?.node?.id)
                || entry.node.id < 1
            ) {
                throw new Error("MyAnimeList returned an invalid anime list entry");
            }
            if (!entries.has(entry.node.id)) entries.set(entry.node.id, entry);
        }
        if (result.paging.next) {
            try { nextPage = new URL(result.paging.next, nextPage).href; }
            catch { throw new Error("MyAnimeList returned an invalid next-page URL"); }
        }
        else nextPage = null;
    }
    return [...entries.values()];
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

// Download one best available video or the exact qualities selected by the command
function downloadResultSongMedia(videoTargetMap) {
    if (autoDownloadSong.includes("video")) {
        const target = getSongMediaTarget(videoTargetMap, 720) ?? getSongMediaTarget(videoTargetMap, 480);
        downloadSong(resolveSongMediaUrl(target));
    }
    else {
        for (const quality of [720, 480]) {
            if (!autoDownloadSong.includes(String(quality))) continue;
            const target = getSongMediaTarget(videoTargetMap, quality);
            downloadSong(resolveSongMediaUrl(target));
        }
    }
    if (autoDownloadSong.includes("mp3")) {
        const target = getSongMediaTarget(videoTargetMap, 0);
        downloadSong(resolveSongMediaUrl(target));
    }
}

// Input audio url, return array buffer data
async function urlToArrayBuffer(url) {
    if (!url) return;
    return await new Promise((resolve, reject) => {
        GM_xmlhttpRequest({
            method: "GET",
            url: url,
            responseType: "arraybuffer",
            onload: (res) => resolve(res.response),
            onerror: (res) => reject(res)
        });
    });
}

// Guess MIME for media downloads (blob type is advisory for save dialog)
function mimeFromFileName(fileName) {
    const n = fileName.toLowerCase();
    if (n.endsWith(".mp3")) return "audio/mpeg";
    if (n.endsWith(".webm")) return "video/webm";
    if (n.endsWith(".mp4")) return "video/mp4";
    if (n.endsWith(".ogg")) return "audio/ogg";
    if (n.endsWith(".m4a")) return "audio/mp4";
    return "application/octet-stream";
}

// Download audio/video file from url
async function downloadSong(url) {
    if (!url) return;
    let objectUrl;
    try {
        const arrayBuffer = await urlToArrayBuffer(url);
        const raw = url.split("/").slice(-1)[0] || "download";
        const fileName = raw.split("?")[0];
        const blob = new Blob([arrayBuffer], { type: mimeFromFileName(fileName) });
        objectUrl = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = objectUrl;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
    }
    catch (error) {
        console.error("downloadSong failed", error);
    }
    finally {
        if (objectUrl) setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
    }
}

// Reverse audio buffer in place
function reverseAudioBuffer(audioBuffer) {
    for (let channel = 0; channel < audioBuffer.numberOfChannels; channel++) {
        const data = audioBuffer.getChannelData(channel);
        const len = data.length;
        const half = Math.floor(len / 2);
        for (let i = 0; i < half; i++) {
            const tmp = data[i];
            data[i] = data[len - 1 - i];
            data[len - 1 - i] = tmp;
        }
    }
    return audioBuffer;
}

// Apply saved login preferences and initialize the autocomplete cache
function applyStartupPreferences() {
    if (lastUsedVersion && GM_info.script.version !== lastUsedVersion) {
        if (alerts.newVersion.popout) {
            popoutMessage("Mega Commands", "updated to version " + GM_info.script.version);
        }
        if (alerts.newVersion.console) {
            console.log("Mega Commands updated to version " + GM_info.script.version);
        }
    }

    // Open dm chat box to yourself on login
    if (selfDM) {
        setTimeout(() => {
            socialTab.startChat(selfName);
            socialTab.chatBar.activeChats[0].object.close();
            socialTab.chatBar.activeChats[0].object.selected();
        }, 100);
    }

    // Automatically change social status on login
    if (autoStatus) {
        const statusMap = {
            "do not disturb": 2,
            "away": 3,
            "offline": 4,
            "invisible": 4,
        };
        const id = statusMap[autoStatus];
        if (id) {
            setTimeout(() => {
                socialTab.socialStatus.changeSocialStatus(id);
            }, 2000);
        }
    }

    if (!dropdown) commandControls.dropdown.set(false);
}

// Loop finished videos while respecting the current loop setting
function bindVideoEndEvents() {
    for (const videoPlayer of quizVideoController.moePlayers) {
        videoPlayer.player.on("ended", () => {
            if (loopVideo) {
                videoPlayer.allowSeeking = true;
                videoPlayer.player.currentTime(0);
            }
        });
    }
}

// Bind a game event, optionally waiting for AMQ's synchronous handlers to finish
function bindGameListener(eventName, handler, { afterClient = false } = {}) {
    const callback = afterClient
        ? data => queueMicrotask(() => handler(data))
        : handler;

    new Listener(eventName, callback).bindListener();
}

// Connect the AMQ event groups in startup order
function bindGameListeners() {
    bindRoomLifecycleListeners();
    bindChatListeners();
    bindRoomListeners();
    bindQuizListeners();
    bindSocialListeners();
    bindNotificationListeners();
}

// Invalidate pending room work before room and quiz listeners run
function bindRoomLifecycleListeners() {
    for (const event of ["Game Starting", "game closed"]) {
        bindGameListener(event, () => {
            resetRoomAutomation();
            cancelAutoStart();
        });
    }
    for (const event of ["Join Game", "Spectate Game"]) {
        bindGameListener(event, (data) => {
            if (data.error) return;
            resetRoomAutomation();
            cancelRejoin();
            cancelAutoStart();
            checkAutoStart();
        });
    }
    bindGameListener("Host Promotion", () => {
        cancelAutoStart();
        checkAutoStart();
    });
}

// Route chat commands independently of optional console logging
function bindChatListeners() {
    bindGameListener("game chat update", (data) => {
        for (const message of data.messages) {
            if (alerts.chat.console) {
                const color = getPlayerColor(message.sender);
                if (color) {
                    console.log(`${getTimeStamp()} 💬 %c${message.sender}%c${message.modMessage ? "Ⓜ️" : ""}: ${message.message}`, `color: ${color}`, "");
                }
                else {
                    console.log(`${getTimeStamp()} 💬 ${message.sender}${message.modMessage ? "Ⓜ️" : ""}: ${message.message}`);
                }
            }
            if (!routeChatCommand(message.message, message.sender, message.teamMessage ? "teamchat" : "chat")
                && coopPaste && message.sender !== selfName && message.message.startsWith(coopPrefix)) {
                if (quiz.inQuiz && !quiz.isSpectator && !isQuizOfTheDay()) {
                    quiz.answerInput.setNewAnswer(message.message.slice(coopPrefix.length));
                }
            }
        }
    });

    bindGameListener("Game Chat Message", (data) => {
        if (alerts.chat.console) {
            console.log(`${getTimeStamp()} 💬 ${data.sender}${data.modMessage ? "Ⓜ️" : ""}: ${data.message}`);
        }
        routeChatCommand(data.message, data.sender, data.teamMessage ? "teamchat" : "chat");
    });

    bindGameListener("chat message", (data) => {
        if (alerts.dm.console) {
            console.log(`${getTimeStamp()} 📩 from ${data.sender}${data.modMessage ? "Ⓜ️" : ""}: ${data.message}`);
        }
        parseIncomingDM(data.message, data.sender);
    });

    bindGameListener("chat message response", (data) => {
        if (alerts.dm.console) {
            console.log(`${getTimeStamp()} 📩 to ${data.target}: ${data.msg}`);
        }
        if (data.msg.trimStart().startsWith(commandPrefix)) {
            parseCommand(data.msg, "dm", data.target);
        }
    });

    bindGameListener("nexus coop chat message", (data) => {
        if (alerts.chat.console) {
            console.log(`${getTimeStamp()} 💬 ${data.sender}: ${data.message}`);
        }
        routeChatCommand(data.message, data.sender, "nexus");
    });
}

// Handle room changes and update host automation in AMQ and Nexus rooms
function bindRoomListeners() {
    bindGameListener("New Rooms", handleNewRooms);

    bindGameListener("Join Game", (data) => {
        handleRoomEntry(data, "Join");
    }, { afterClient: true });

    bindGameListener("Spectate Game", (data) => {
        handleRoomEntry(data, "Spectate");
    }, { afterClient: true });

    bindGameListener("New Player", () => {
        checkAutoHost();
        if (hidePlayers && lobby.inLobby) lobbyHidePlayers();
    }, { afterClient: true });

    bindGameListener("New Spectator", checkAutoHost, { afterClient: true });

    bindGameListener("Player Left", checkAutoPause, { afterClient: true });

    bindGameListener("Player Ready Change", () => {
        checkAutoStart();
    });

    bindGameListener("Room Settings Changed", () => {
        cancelAutoStart();
        checkAutoStart();
        checkAutoReady();
    }, { afterClient: true });

    bindGameListener("Player Changed To Spectator", (data) => {
        if (data.playerDescription.name === selfName) {
            for (const feature of ["autoThrow", "autoVoteSkip", "resultSkip"]) cancelSongTimers(feature);
            queueMicrotask(checkAutoSwitch);
        }
    });

    bindGameListener("Spectator Change To Player", (data) => {
        if (data.name === selfName) {
            checkAutoReady();
            checkAutoStart();
            checkAutoSwitch();
        }
        if (hidePlayers && lobby.inLobby) lobbyHidePlayers();
    }, { afterClient: true });

    bindGameListener("Host Promotion", () => {
        checkAutoHost();
        checkAutoReady();
        if (hidePlayers && lobby.inLobby) lobbyHidePlayers();
    }, { afterClient: true });

    // Recheck auto host after Nexus updates the party roster or host
    bindGameListener("nexus lobby host change", checkAutoHost, { afterClient: true });
    bindGameListener("new nexus player", checkAutoHost, { afterClient: true });
    bindGameListener("nexus player leave", checkAutoHost, { afterClient: true });
}

// Check the room list for configured player and room alerts
function handleNewRooms(data) {
    for (const room of data.standard) {
        const players = [...room.allPlayers.players, ...room.allPlayers.spectators].map((player) => player.name);
        if (playerDetection.invisible) {
            const list = players.filter(p => Object.hasOwn(socialTab.offlineFriends, p));
            if (list.length) {
                popoutMessage(`${list.join(", ")} (invisible)`, `Room ${room.id}: ${room.settings.roomName}`);
            }
        }
        if (playerDetection.players.length) {
            for (const player of playerDetection.players) {
                if (players.includes(player)) {
                    popoutMessage(player, `Room ${room.id}: ${room.settings.roomName}`);
                }
            }
        }
    }
}

// Hide players once the native quiz and its avatar slots are present
function applyQuizPlayerVisibility() {
    if (hidePlayers && quiz.inQuiz) quizHidePlayers();
}

// Check the current identity after AMQ has added any late joiners
function handlePostAnswerResults(data) {
    if (!quiz.inQuiz) return;
    if (data.lateJoinPlayers?.length) applyQuizPlayerVisibility();
    if (autoVoteSkip !== "correct") return;
    const player = data.players.find(result => result.gamePlayerId === quiz.ownGamePlayerId);
    if (player?.correct) {
        scheduleSongTask("resultSkip", () => {
            if (autoVoteSkip === "correct" && !quiz.skipController._toggled) quiz.skipClicked();
        }, 1, "replay", true);
    }
}

// Keep song automation and quiz transitions in the same lifecycle order
function bindQuizListeners() {
    bindGameListener("Game Starting", () => {
        for (const name of [
            "autoVoteSkip",
            "autoKey",
            "autoCopy",
            "autoHint",
            "autoThrow",
            "autoMute",
            "muteReplay",
            "muteSubmit",
            "videoSpeed",
            "autoDownloadSong",
            "autoDownloadJson",
            "autoShareAnswer",
            "coopPaste",
        ]) {
            const text = getSettingSummary(name);
            if (text) sendSystemMessage(text);
        }
    });
    bindGameListener("Game Starting", applyQuizPlayerVisibility, { afterClient: true });

    bindGameListener("quiz ready", (data) => {
        if (alerts.quizStart.console) {
            const mode = lobby.settings?.gameMode ?? quiz.gameMode;
            const songs = data.numberOfSongs;
            const players = Object.keys(quiz.players).length;
            console.log(`${getTimeStamp()} ${mode} Quiz Starting - ${songs} songs, ${players} player${players === 1 ? "" : "s"}`);
        }
    });

    bindGameListener("battle royal phase over", () => {
        if (printLoot && !battleRoyal.isSpectator) {
            const cc = battleRoyal.collectionController;
            const lootNames = cc.entries.map((entry) => entry.$entry.text().slice(2));
            sendSystemMessage(`Loot: ${cc.entries.length}/${cc.size}`, lootNames.join("<br>"));
        }
    });
    bindGameListener("battle royal phase over", applyQuizPlayerVisibility, { afterClient: true });

    bindGameListener("quiz next video info", (data) => {
        prepareNextSongAudio(data);
    });

    bindGameListener("play next song", handleNextSong);

    bindGameListener("team member answer", (data) => {
        if (autoCopy && autoCopy === quiz.players[data.gamePlayerId]._name.toLowerCase()) {
            const currentText = quiz.answerInput.typingInput.$input.val();
            quiz.answerInput.setNewAnswer(data.answer);
            quiz.answerInput.typingInput.$input.val(currentText);
        }
        if (autoVoteSkip === "valid" && !quiz.skipController._toggled && data.answer.length > 2
            && getAnimeAutocompleteIndex().lowerNameSet.has(data.answer.toLowerCase())) {
            quiz.skipClicked();
        }
    });

    bindGameListener("guess phase over", () => {
        finishGuessAutomation();
        if (dropdownInSpec && quiz.isSpectator) {
            scheduleSongTask("dropdown", () => {
                if (!autoCompleteController.list.length) {
                    autoCompleteController.updateList();
                }
                quiz.answerInput.typingInput.$input.removeAttr("disabled");
            }, 1, "replay");
        }
    });

    bindGameListener("answer results", (data) => {
        finishGuessAutomation();
        if (muteReplay) setMuteReason("replay", true);
        if (autoDownloadSong.length) downloadResultSongMedia(data.songInfo.videoTargetMap);
    });

    bindGameListener("answer results", handlePostAnswerResults, { afterClient: true });
    bindGameListener("player late join", applyQuizPlayerVisibility, { afterClient: true });

    bindGameListener("player hidden", (data) => {
        if (alerts.hiddenPlayers.popout) {
            popoutMessage("Player Hidden", data.name);
        }
        if (alerts.hiddenPlayers.chat) {
            sendSystemMessage("Player Hidden: " + data.name);
        }
        if (alerts.hiddenPlayers.console) {
            console.log(`${getTimeStamp()} 🚫 player hidden: ${data.name}`);
        }
    });

    bindGameListener("return lobby vote start", () => {
        if (autoVoteLobby) {
            setTimeout(() => {
                quiz.returnVoteController.buttonSelected(quiz.returnVoteController.$VOTE_YES_BUTTON);
                quiz.returnVoteController.vote(true);
            }, 100);
        }
    });

    bindGameListener("return lobby vote result", (data) => {
        if (data.passed) {
            if (autoDownloadJson.includes("all") ||
                (autoDownloadJson.includes("solo") && quiz.soloMode) ||
                (autoDownloadJson.includes("ranked") && isQuizOfTheDay()) ||
                (autoDownloadJson.includes("tour") && hostModal.$roomName.val().toLowerCase().includes("tour"))) {
                $("#shHistoryTab").trigger("click");
                setTimeout(() => {
                    popoutMessage("Auto Download JSON", $(".shGameTitleInner").first().text().trim());
                    $(".shGameTitleInner .shGameDownloadIcon").first().trigger("click");
                }, 100);
            }
        }
    });

    bindGameListener("quiz end result", handleQuizEndResult);

    bindGameListener("quiz over", resetRoomAutomation);
    bindGameListener("quiz over", () => {
        if (!lobby.inLobby) return;
        checkAutoHost();
        checkAutoSwitch();
        if (hidePlayers) lobbyHidePlayers();
    }, { afterClient: true });
}

// Apply playback speed and start automation for the new song
function handleNextSong(data) {
    if (videoSpeed.length) {
        const speed = randomNumberInRange(...videoSpeed);
        for (const videoPlayer of quizVideoController.moePlayers) {
            if (!videoPlayer.encrypted) {
                videoPlayer.playbackRate = speed;
            }
        }
    }
    startSongAutomation(data);
    if (dropdownInSpec && quiz.isSpectator) {
        scheduleSongTask("dropdown", () => {
            if (!autoCompleteController.list.length) {
                autoCompleteController.updateList();
            }
            quiz.answerInput.typingInput.$input.removeAttr("disabled").val("");
        }, 1);
    }
}

// Log the final scores and download results when configured
function handleQuizEndResult(data) {
    if (alerts.quizEnd.console) {
        let text = `${getTimeStamp()} ${quiz.gameMode} Quiz End Result:`;
        const sortedEntries = Object.values(quiz.scoreboard.playerEntries).sort((a, b) => b.currentScore - a.currentScore);
        for (const entry of sortedEntries) {
            text += `\n${entry.name}: ${entry.currentScore}`;
        }
        console.log(text);
    }
    if (autoDownloadJson.includes("all") ||
        (autoDownloadJson.includes("solo") && quiz.soloMode) ||
        (autoDownloadJson.includes("ranked") && isQuizOfTheDay()) ||
        (autoDownloadJson.includes("tour") && hostModal.$roomName.val().toLowerCase().includes("tour"))) {
        $("#shHistoryTab").trigger("click");
        setTimeout(() => {
            const $title = $(".shGameTitleInner").first();
            popoutMessage("Auto Download JSON", $title.text().trim());
            $title.find(".shGameDownloadIcon").trigger("click");
        }, 100);
    }
}

// Handle invites and friend changes using the current automation preferences
function bindSocialListeners() {
    bindGameListener("game invite", (data) => {
        if (autoAcceptInvite && !inRoom() && checkAutoInvite(data.sender)) {
            roomBrowser.fireSpectateGame(data.gameId, undefined, true);
        }
    });

    bindGameListener("nexus game invite", (data) => {
        if (autoAcceptInvite && !inRoom() && checkAutoInvite(data.sender)) {
            socket.sendCommand({ type: "nexus", command: "join dungeon lobby", data: { lobbyId: data.lobbyId } });
        }
    });

    bindGameListener("friend state change", (data) => {
        if (alerts.onlineFriends.popout && data.online) {
            popoutMessage(`${data.name} online`, "");
        }
        else if (alerts.offlineFriends.popout && !data.online) {
            popoutMessage(`${data.name} offline`, "");
        }
        if (data.online && autoInvite === data.name.toLowerCase() && inRoom() && !isInYourRoom(autoInvite) && !isSoloMode() && !isQuizOfTheDay()) {
            sendSystemMessage(`${data.name} online: auto inviting`);
            scheduleRoomAction(() => {
                if (
                    autoInvite === data.name.toLowerCase()
                    && Object.hasOwn(socialTab.onlineFriends, data.name)
                    && inRoom()
                    && !isInYourRoom(autoInvite)
                    && !isSoloMode()
                    && !isQuizOfTheDay()
                ) {
                    socket.sendCommand({ type: "social", command: "invite to game", data: { target: data.name } });
                }
            }, 1000);
        }
        else if (alerts.onlineFriends.chat && data.online) {
            sendSystemMessage(`${data.name} online`);
        }
        else if (alerts.offlineFriends.chat && !data.online) {
            sendSystemMessage(`${data.name} offline`);
        }
        if (alerts.onlineFriends.console && data.online) {
            console.log(`${getTimeStamp()} 🟢 ${data.name} online`);
        }
        else if (alerts.offlineFriends.console && !data.online) {
            console.log(`${getTimeStamp()} 🔴 ${data.name} offline`);
        }
    });

    bindGameListener("friend name change", (data) => {
        if (alerts.nameChange.popout) {
            popoutMessage("friend name change", `${data.oldName} => ${data.newName}`);
        }
        if (alerts.nameChange.chat) {
            sendSystemMessage(`friend name change: ${data.oldName} => ${data.newName}`);
        }
        if (alerts.nameChange.console) {
            console.log(`${getTimeStamp()} friend name change: ${data.oldName} => ${data.newName}`);
        }
    });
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

// Deliver configured server notices and donation alerts
function bindNotificationListeners() {
    bindGameListener("popout message", (data) => {
        if (data.header?.key?.includes("quiz_of_the_day")) {
            if (alerts.rankedStarting.console) {
                const header = localizationHandler.translate(data.header.key, data.header.data, true);
                const message = localizationHandler.translate(data.message.key, data.message.data, true);
                console.log(`${getTimeStamp()} 📢 ${header}   ${message}`);
            }
        }
    });

    bindGameListener("new donation", (data) => {
        if (alerts.donation.console) {
            console.log(`${getTimeStamp()} 📢 ${data.donation.username} donated $${data.donation.amount} for ${data.donation.avatarName}`);
        }
    });

    bindGameListener("server restart", (data) => {
        if (alerts.serverStatus.console) {
            console.log(`${getTimeStamp()} 📢 ${data.msg}`);
        }
    });

    bindGameListener("server state change", (data) => {
        if (alerts.serverStatus.chat) {
            sendSystemMessage(`Server Status: ${data.name} ${data.online ? "online" : "offline"}`);
        }
        if (alerts.serverStatus.popout) {
            popoutMessage("Server Status", `${data.name} ${data.online ? "online" : "offline"}`);
        }
        if (alerts.serverStatus.console) {
            console.log(`${getTimeStamp()} Server Status: ${data.name} ${data.online ? "online" : "offline"}`);
        }
    });
}

// Bind quiz answer inputs and the battle royale loot shortcut
function bindQuizUiEvents() {
    // Monitor the answer input box
    $("#qpAnswerInput").on("input", (event) => {
        if (autoKey) {
            const answer = event.target.value || " ";
            if (quiz.cslActive) quiz.cslControls.updateAnswer(answer);
            else socket.sendCommand({ type: "quiz", command: "quiz answer", data: { answer } });
            if (autoShareAnswer && !isQuizOfTheDay()) {
                sendMessage(event.target.value, "chat");
            }
        }
    }).on("keypress", (event) => {
        if (event.key === "Enter") {
            if (muteSubmit) setMuteReason("submit", true);
            if (coopPaste && !isQuizOfTheDay()) {
                sendMessage(coopPrefix + event.target.value, "chat");
            }
            if (autoShareAnswer && !isQuizOfTheDay()) {
                sendMessage(event.target.value, "chat");
            }
        }
    });

    // Monitor the multiple choice container
    $("#qpMultipleChoiceContainer").on("click", (event) => {
        if (event.target.classList.contains("qpMultipleChoiceEntryText")) {
            if (muteSubmit) setMuteReason("submit", true);
            if (coopPaste && !isQuizOfTheDay()) {
                sendMessage(coopPrefix + event.target.textContent, "chat");
            }
            if (autoShareAnswer && !isQuizOfTheDay()) {
                sendMessage(event.target.textContent, "chat");
            }
        }
    });

    // Battle royale popovers
    $("#brMap").on("keypress", (event) => {
        if (event.key === " " && printLoot && battleRoyal.inView) {
            $("#brMapContent .brMapObject").popover($(".popover").length ? "hide" : "show");
        }
    });
}

// Enable profile footer buttons when AMQ updates the profile panel
function observeProfileButtons() {
    new MutationObserver(function () {
        if (enableAllProfileButtons) {
            $("#playerProfileLayer .ppFooterOptionIcon").removeClass("disabled");
        }
    }).observe(document.querySelector("#playerProfileLayer"), { childList: true });
}

// Restore the saved room destination and clear one-time navigation
function joinStartupRoom() {
    const destination = autoJoinRoom;
    if (!destination) return;
    if (destination.rejoin) {
        confirmStartupRejoin(destination);
        return;
    }
    openSavedDestination(destination);
    if (destination.temp) {
        autoJoinRoom = false;
        saveSettings();
    }
}

// Accept the matching rejoin prompt once or silently expire the one-time request
function confirmStartupRejoin(destination) {
    const nexusGame = destination.type === "nexus solo" || destination.type === "nexus coop";
    const titleKey = nexusGame ? "nexus.rejoin_prompt.title" : "quiz.rejoin_prompt.title";
    const observer = new MutationObserver(confirmRejoin);
    const expiry = setTimeout(stopWaiting, 10000);
    function stopWaiting() {
        clearTimeout(expiry);
        observer.disconnect();
        if (destination.temp && autoJoinRoom === destination) {
            autoJoinRoom = false;
            saveSettings();
        }
    }
    function confirmRejoin() {
        if (autoJoinRoom !== destination) {
            stopWaiting();
            return;
        }
        if (!Swal.isVisible()) return;
        const title = localizationHandler.translate(titleKey);
        if (Swal.getTitle().textContent !== title) return;
        stopWaiting();
        Swal.clickConfirm();
    }
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["class", "style"] });
    confirmRejoin();
}

// Dispatch a saved destination after the room listeners and UI are ready
function openSavedDestination(destination) {
    switch (destination.type) {
        case "solo":
            hostModal.setModeHostGame(true);
            hostModal.changeSettings({ ...destination.settings, roomName: destination.settings.roomName || "Solo" });
            // Queue hosting on the same page timers that apply the native settings update
            unsafeWindow.setTimeout(() => { roomBrowser.host(); }, 1);
            return;
        case "ranked novice":
            joinRanked("NOVICE");
            return;
        case "ranked expert":
        case "themed":
            joinRanked("EXPERT");
            return;
        case "jam":
            roomBrowser.fireJoinJamGame();
            return;
        case "multiplayer":
            if (destination.joinAsPlayer) {
                roomBrowser.fireJoinLobby(destination.id, destination.password);
            }
            else {
                roomBrowser.fireSpectateGame(destination.id, destination.password);
            }
            return;
        case "nexus coop":
            if (destination.id) {
                socket.sendCommand({ type: "nexus", command: "join dungeon lobby", data: { lobbyId: destination.id } });
            }
            else {
                socket.sendCommand({ type: "nexus", command: "setup dungeon lobby", data: { typeId: 1, coop: true } });
            }
            return;
        case "nexus solo":
            socket.sendCommand({ type: "nexus", command: "setup dungeon lobby", data: { typeId: 1, coop: false } });
    }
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

// Register script information for the installed userscripts menu
function registerScriptInfo() {
    AMQ_addScriptData({
        name: "Mega Commands",
        author: "kempanator",
        version: GM_info.script.version,
        link: "https://github.com/kempanator/amq-scripts/raw/main/amqMegaCommands.user.js",
        description: `
            <p>A large collection of commands for quality of life improvements and automation utilities</p>
            <ul><b>Disable these scripts if you have them</b>
                <li>- dice roller by thejoseph98/joske2865</li>
                <li>- chat commands by nyamu</li>
                <li>- auto ready by nyamu</li>
                <li>- auto answer on keypress by (unknown)</li>
                <li>- command invite by minigamer42</li>
                <li>- no dropdown by juvian</li>
                <li>- no sample reset by miyuki</li>
            </ul>
            <p>See all commands: <button id="mcScriptDataHelpButton" style="color: black">Help</button></p>
        `
    });

    $("#mcScriptDataHelpButton").on("click", () => {
        switchTab("mcDocumentation");
        $("#installedModal").modal("hide");
        $("#mcSettingsModal").modal("show");
    });
}

// Apply styles
function applyStyles() {
    let css = /*css*/ `
        :where(#mcSettingsModal, .mcCommandPicker),
        :where(#mcSettingsModal, .mcCommandPicker) * {
            scrollbar-color: color-mix(in srgb, currentColor 35%, transparent) transparent;
            scrollbar-width: thin;
        }
        #mcTabContainer > .tab {
            display: flex;
            align-items: flex-start;
            justify-content: center;
            background: transparent;
            border: 0;
        }
        #mcTabContainer > .tab > .h5 {
            font-size: inherit;
            margin: 5px 0;
        }
        #mcInfoTab {
            min-width: 45px;
        }
        .mcCommandPicker[hidden],
        .mcCommandPickerDetail[hidden] {
            display: none;
        }
        .mcCommandPicker {
            position: fixed;
            z-index: 1045;
            box-sizing: border-box;
            display: flex;
            flex-direction: column;
            overflow: hidden;
            background: var(--primaryColor, #282828);
            color: var(--textColor, #e6e6e6);
            border: 1px solid var(--secondaryColor, #555);
            border-radius: 5px;
            box-shadow: 0 4px 12px var(--boxShadowColor, #0008);
            font-size: 13px;
            line-height: 1.4;
            text-align: left;
        }
        .mcCommandPickerBody {
            display: grid;
            grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
            grid-template-rows: minmax(0, 1fr);
            min-height: 0;
            overflow: hidden;
        }
        /* Keep the rows in place as the usage preview changes. */
        .mcCommandPickerBody:has(.mcCommandPickerDetail:not([hidden])) {
            height: 210px;
        }
        .mcCommandPickerList,
        .mcCommandPickerDetail {
            min-height: 0;
            overflow-y: auto;
            overflow-wrap: anywhere;
        }
        .mcCommandPickerList {
            padding: 4px;
        }
        .mcCommandPickerList:has(+ .mcCommandPickerDetail[hidden]) {
            grid-column: 1 / -1;
        }
        .mcCommandPickerRow {
            display: flex;
            flex-wrap: wrap;
            align-items: baseline;
            gap: 2px 7px;
            width: 100%;
            padding: 5px 7px;
            color: inherit;
            background: transparent;
            border: 0;
            border-radius: 3px;
            text-align: left;
        }
        .mcCommandPickerRow.selected,
        .mcCommandPickerRow:hover {
            background: color-mix(in srgb, var(--accentColor, #80c7ff) 25%, var(--primaryColor, #282828));
        }
        .mcCommandPicker code {
            padding: 0;
            color: inherit;
            background: transparent;
            font-size: 12px;
        }
        .mcCommandPickerRow small,
        .mcCommandPickerKeys,
        .mcCommandPickerEmpty {
            color: color-mix(in srgb, currentColor 82%, transparent);
        }
        .mcCommandPickerDetail {
            padding: 7px 9px;
            border-left: 1px solid var(--secondaryColor, #555);
        }
        .mcCommandPickerDetail code {
            display: block;
        }
        .mcCommandPickerMoreUsage {
            margin-top: 6px;
        }
        .mcCommandPickerDetail p {
            margin: 5px 0 0;
        }
        .mcCommandPickerKeys {
            flex-shrink: 0;
            display: flex;
            flex-wrap: wrap;
            gap: 2px 12px;
            padding: 4px 8px;
            border-top: 1px solid var(--secondaryColor, #555);
            font-size: 11px;
        }
        .mcCommandPickerEmpty {
            padding: 5px 7px;
        }
        @media (max-width: 420px) {
            .mcCommandPickerBody {
                grid-template-columns: minmax(0, 1fr);
            }
            .mcCommandPickerBody:has(.mcCommandPickerDetail:not([hidden])) {
                height: 250px;
                grid-template-rows: minmax(0, 2fr) minmax(0, 3fr);
            }
            .mcCommandPickerDetail {
                border-left: 0;
                border-top: 1px solid var(--secondaryColor, #555);
            }
        }
        .mcActiveHeader {
            display: flex;
            min-height: 34px;
            border-top: 1px solid color-mix(in srgb, currentColor 9%, transparent);
        }
        .mcActiveHeader:hover, .mcDocumentationRow:hover, #mcHotkeyGroups tr:hover {
            background: color-mix(in srgb, currentColor 4%, transparent);
        }
        .mcActiveHeader:has(+ .mcActiveOptions:not([hidden])) {
            background: color-mix(in srgb, var(--accentColor, #337ab7) 32%, transparent);
            box-shadow: inset 3px 0 var(--accentColorContrast, #80c7ff);
        }
        .mcActiveHeader button {
            padding: 0;
            border: 0;
            background: transparent;
            color: inherit;
        }
        .mcActiveHeader button:focus-visible {
            outline: 2px solid var(--accentColorContrast, #80c7ff);
            outline-offset: -2px;
        }
        .mcActiveHeader .mcActiveConfigure {
            display: flex;
            flex: 1;
            align-items: center;
            gap: 6px;
            min-width: 0;
            padding: 5px 0 5px 11px;
            text-align: left;
        }
        .mcActiveTitle {
            overflow-wrap: anywhere;
        }
        .mcActiveConfigure:hover .mcActiveTitle {
            text-decoration: underline;
        }
        .mcActiveSummary {
            margin-left: auto;
            max-width: 45%;
            overflow: hidden;
            color: var(--accentColorContrast, #80c7ff);
            font-size: 12px;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .mcActiveButton {
            position: relative;
            flex: 0 0 55px;
            font-size: 0;
        }
        .mcActiveButton:not(.mcActiveButtonUnavailable)::before,
        .mcActiveButton:not(.mcActiveButtonUnavailable)::after {
            content: "";
            position: absolute;
            top: 50%;
            transform: translateY(-50%);
            border-radius: 12px;
        }
        .mcActiveButton::before {
            left: 10px;
            width: 35px;
            height: 19px;
            background: #686b6f;
            box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.1);
        }
        .mcActiveButton::after {
            left: 13px;
            width: 13px;
            height: 13px;
            background: white;
            box-shadow: 0 1px 2px rgba(0, 0, 0, 0.3);
        }
        .mcActiveButtonEnabled::before {
            background: var(--accentColor, #337ab7);
        }
        .mcActiveButtonEnabled::after {
            left: 29px;
        }
        .mcActiveButton:hover::before {
            outline: 2px solid var(--accentColorContrast, #80c7ff);
        }
        .mcActiveButtonUnavailable {
            font-size: 14px;
            opacity: 0.6;
        }
        .mcActiveOptions {
            display: grid;
            gap: 9px;
            padding: 10px 11px;
            background: color-mix(in srgb, currentColor 4%, transparent);
        }
        .mcActiveHelp {
            font-size: 13px;
            overflow-wrap: anywhere;
        }
        .mcActiveHelp code {
            padding: 0;
            color: var(--accentColorContrast, #80c7ff);
            background: transparent;
        }
        .mcActiveForm {
            display: flex;
            flex-wrap: wrap;
            align-items: flex-end;
            gap: 8px;
        }
        .mcActiveFields {
            display: flex;
            flex: 1 1 160px;
            flex-wrap: wrap;
            align-items: flex-end;
            gap: 6px;
            min-width: 0;
        }
        .mcActiveField {
            display: grid;
            flex: 1 1 90px;
            gap: 3px;
            min-width: 0;
            margin: 0;
            font-size: 12px;
            font-weight: normal;
        }
        .mcActiveWideField {
            flex-basis: 100%;
        }
        .mcActiveField .form-control {
            min-width: 0;
            color: var(--textColor, #e6e6e6);
            background: var(--primaryColor, #242424);
            border-color: var(--secondaryColor, #555);
        }
        .mcActiveChoices {
            display: flex;
            flex-wrap: wrap;
            gap: 4px 8px;
            min-width: 0;
            margin: 0;
        }
        .mcActiveChoices legend {
            margin: 0 0 3px;
            border: 0;
            color: inherit;
            font-size: 12px;
        }
        .mcActiveChoices label {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            margin: 0;
            font-size: 12px;
            font-weight: normal;
        }
        .mcActiveChoices input {
            margin: 0;
        }
        .mcActiveError {
            flex-basis: 100%;
            font-size: 12px;
        }
        #mcActiveContainer [hidden] {
            display: none;
        }
        @media (max-width: 590px) {
            #mcTabContainer {
                display: flex;
                flex-wrap: wrap;
                min-width: 0;
                height: auto;
            }
            #mcTabContainer > .tab {
                height: 27px;
            }
            #mcInfoTab {
                margin-left: auto;
            }
        }
        .mcDocumentationToolbar,
        .mcDocumentationBrowser {
            display: grid;
            gap: 12px;
        }
        .mcDocumentationToolbar {
            grid-template-columns: minmax(0, 1fr) 188px;
        }
        .mcDocumentationToolbar > div,
        #mcDocumentationResults {
            position: relative;
        }
        .mcDocumentationToolbar i {
            position: absolute;
            top: 50%;
            transform: translateY(-50%);
            left: 12px;
            opacity: 0.8;
            pointer-events: none;
        }
        .mcDocumentationToolbar .fa-caret-down {
            left: auto;
            right: 12px;
        }
        .mcDocumentationToolbar .form-control {
            height: 32px;
            padding-left: 34px;
            color: inherit;
            background: var(--primaryColor, #242424);
            border-color: var(--secondaryColor, #555);
        }
        .mcDocumentationToolbar .form-control::placeholder {
            color: color-mix(in srgb, currentColor 78%, transparent);
        }
        #mcDocumentationCategory {
            appearance: none;
            padding: 0 28px 0 34px;
            cursor: pointer;
        }
        .mcDocumentationBrowser {
            grid-template-columns: 220px minmax(0, 1fr);
            align-items: start;
            overflow-wrap: anywhere;
        }
        .mcDocumentationBrowser .mcSettingsPanel {
            display: flex;
            flex-direction: column;
            max-height: clamp(240px, 100dvh - 250px, 500px);
        }
        .mcDocumentationBrowser h4 {
            flex: none;
        }
        #mcDocumentationResults,
        #mcDocumentationDetail {
            overflow-y: auto;
        }
        .mcDocumentationRow {
            display: block;
            width: 100%;
            padding: 7px 11px;
            border: 0;
            border-top: 1px solid rgba(255, 255, 255, 0.08);
            background: transparent;
            color: inherit;
            text-align: left;
        }
        .mcDocumentationRow.selected {
            background: color-mix(in srgb, var(--accentColor, #337ab7) 32%, transparent);
            box-shadow: inset 3px 0 var(--accentColorContrast, #80c7ff);
        }
        .mcDocumentationRow:focus {
            outline: none;
        }
        .mcDocumentationBrowser code {
            padding: 0;
            background: transparent;
            color: inherit;
            white-space: pre-wrap;
            font-size: 13px;
        }
        #mcCopyCommand {
            flex: none;
            margin-left: auto;
            padding: 0;
            border: 0;
            background: transparent;
            color: inherit;
            font-size: 12px;
        }
        #mcCopyCommand i {
            margin-right: 4px;
        }
        #mcCopyCommand:is(:hover, :focus-visible),
        #mcDocumentationDetail code {
            color: var(--accentColorContrast, #80c7ff);
        }
        #mcDocumentationDetail,
        #mcDocumentationResults p {
            padding: 12px;
        }
        .mcDocumentationAliases {
            display: flex;
            flex-wrap: wrap;
            align-items: baseline;
            gap: 10px;
        }
        #mcDocumentationDetail p {
            margin: 0 0 6px;
        }
        #mcDocumentationDetail h5 {
            margin: 16px 0 9px;
            font-size: 14px;
            font-weight: 600;
        }
        #mcDocumentationDetail .mcDocumentationSyntax {
            display: block;
            padding: 8px 10px;
            margin-top: 5px;
            background: rgba(0, 0, 0, 0.24);
            border-radius: 4px;
        }
        .mcDocumentationExamples {
            display: grid;
            grid-template-columns: fit-content(56%) 1fr;
            font-size: 13px;
        }
        .mcDocumentationExamples > :is(code, span) {
            border-radius: 0;
            padding: 7px 0;
            border-top: 1px solid rgba(255, 255, 255, 0.08);
        }
        .mcDocumentationExamples > span {
            padding-left: 16px;
        }
        @media (max-width: 620px) {
            .mcDocumentationToolbar,
            .mcDocumentationBrowser {
                grid-template-columns: minmax(0, 1fr);
            }
            #mcDocumentationResults {
                max-height: 170px;
            }
            #mcCommandPanel {
                max-height: none;
            }
        }
        #mcHotkeyGroups table, #mcHotkeyGroups tbody {
            display: block;
        }
        #mcHotkeyGroups tr {
            display: flex;
            align-items: center;
            justify-content: space-between;
            min-height: 38px;
            border-top: 1px solid color-mix(in srgb, currentColor 9%, transparent);
        }
        #mcHotkeyGroups td {
            padding: 5px 10px;
            overflow-wrap: anywhere;
        }
        #mcHotkeyGroups td:last-child {
            display: flex;
            align-items: center;
            gap: 5px;
            flex-shrink: 0;
            max-width: calc(100% - 90px);
            padding-left: 0;
        }
        #mcHotkeyGroups .hk-input {
            min-width: 56px;
            min-height: 26px;
            padding: 3px 8px;
            border: 1px solid var(--secondaryColor, #666);
            border-radius: 4px;
            color: inherit;
            background: rgba(0, 0, 0, 0.22);
            font-size: 12px;
            white-space: normal;
        }
        #mcHotkeyGroups .hk-input.unset {
            border-style: dashed;
            background: transparent;
            font-size: 0;
        }
        #mcHotkeyGroups .hk-input.unset::before {
            content: "Bind";
            font-size: 12px;
        }
        #mcHotkeyGroups .hk-input:hover, #mcHotkeyGroups .hk-input.recording {
            color: var(--accentColorContrast, #80c7ff);
            border-color: currentColor;
        }
        #mcHotkeyGroups .hk-clear {
            flex: 0 0 24px;
            height: 26px;
        }
        #mcHotkeyGroups .hk-clear, #mcStorageDelete {
            padding: 0;
            border: 0;
            color: inherit;
            background: transparent;
        }
        #mcHotkeyGroups .hk-clear:is(:hover, :focus-visible),
        #mcStorageDelete:is(:hover, :focus-visible) {
            color: #ff6262;
        }
        .mcSharedHotkey {
            display: block;
            color: #ffd18a;
            font-size: 12px;
        }
        .mcCheckboxOption {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            margin: 0;
            padding: 4px 7px;
            border-radius: 3px;
            font-weight: normal;
            cursor: pointer;
        }
        .mcCheckboxOption:hover {
            background: rgba(255, 255, 255, .08);
        }
        .mcCheckboxOption > input {
            margin: 0;
            cursor: inherit;
        }
        #mcPersistOptions {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(175px, 1fr));
            gap: 2px 12px;
        }
        #mcAlertsTable {
            width: 100%;
            table-layout: fixed;
        }
        #mcAlertsTable th {
            padding: 8px 11px;
            vertical-align: middle;
            line-height: 20px;
        }
        #mcAlertsTable thead th > span {
            display: flex;
            align-items: center;
            gap: 4px;
        }
        #mcAlertsTable thead {
            background: var(--mcPanelHeader);
        }
        #mcAlertsTable thead th:not(:first-child) {
            width: 16%;
            padding-inline: 0;
            text-align: center;
        }
        #mcAlertsTable tbody th {
            padding-block: 5px;
            font-weight: normal;
        }
        #mcAlertsTable tbody tr {
            border-top: 1px solid color-mix(in srgb, currentColor 9%, transparent);
        }
        #mcAlertsTable td {
            padding: 0;
            vertical-align: middle;
            text-align: center;
        }
        #mcAlertsTable label {
            display: grid;
            place-items: center;
            min-height: 32px;
            margin: 0;
            cursor: pointer;
        }
        #mcAlertsTable input {
            width: 17px;
            height: 17px;
            margin: 0;
            accent-color: var(--accentColor, #337ab7);
            cursor: pointer;
        }
        .mcAlertUnavailable {
            opacity: 0.55;
        }
        @media (max-width: 500px) {
            #mcAlertsTable thead th {
                font-size: 12px;
            }
            #mcAlertsTable thead th:not(:first-child) {
                width: 20%;
            }
        }
        .mcAlertSummaryTable {
            border-collapse: collapse;
            text-align: left;
        }
        .mcAlertSummaryTable th {
            padding: 2px 8px;
            border-bottom: 1px solid #ccc;
        }
        .mcAlertSummaryTable td {
            padding: 2px 8px;
        }
        .mcAlertSummaryTable .mcAlertSummaryBool {
            text-align: center;
        }
        #mcSettingsModal > .modal-dialog {
            --mcDialogMargin: 10px;
            max-width: calc(100vw - 20px);
            margin: var(--mcDialogMargin) auto;
        }
        #mcSettingsModal > .modal-dialog > .modal-content {
            display: flex;
            flex-direction: column;
            max-height: calc(100dvh - 2 * var(--mcDialogMargin));
        }
        #mcSettingsModal :is(.modal-header, #mcTabContainer, .modal-footer) {
            flex-shrink: 0;
        }
        #mcSettingsModal .modal-body, #mcSettingsModal .modal-footer {
            padding: 12px;
        }
        #mcSettingsModal .modal-body {
            min-height: 0;
            overflow-y: auto;
        }
        @media (min-width: 768px) {
            #mcSettingsModal > .modal-dialog {
                --mcDialogMargin: 30px;
            }
        }
        #mcSettingsModal .tabSection {
            color: var(--textColor, #e6e6e6);
        }
        #mcSettingsModal .tabSection, .mcSettingsStack, .mcSettingsColumns {
            display: grid;
            grid-auto-columns: minmax(0, 1fr);
            gap: 12px;
        }
        .mcSettingsColumns {
            grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
            align-items: start;
        }
        .mcSettingsPanel {
            --mcPanelHeader: var(--primaryColor, #1b1b1b);
            --mcPanelBackground: color-mix(in srgb, var(--primaryColor), var(--secondaryColor));
            min-width: 0;
            overflow: hidden;
            background: var(--mcPanelBackground, #333333);
            border-radius: 4px;
        }
        .mcSettingsPanel > h4 {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 8px;
            margin: 0;
            padding: 9px 10px;
            background: var(--mcPanelHeader);
            font-size: 14px;
            font-weight: 600;
        }
        .mcSettingsPanel > h4 > i {
            opacity: 0.8;
        }
        .mcOrderEditors > .mcSettingsPanel {
            overflow: visible;
        }
        .mcOrderToolbar {
            display: flex;
            align-items: center;
            gap: 9px;
            padding: 7px 10px;
            border-radius: 4px 4px 0 0;
            background: var(--mcPanelHeader);
        }
        .mcOrderToolbar h4 {
            margin: 0;
            font-size: 14px;
            font-weight: 600;
        }
        .mcOrderToggle {
            cursor: pointer;
            min-height: 30px;
        }
        .mcOrderToolbar .dropdown {
            margin-left: auto;
        }
        .mcOrderToolbar .dropdown-toggle {
            width: 32px;
            height: 30px;
            padding: 0;
            background: var(--primaryColor, #393939);
            color: inherit;
            border: 1px solid var(--secondaryColor, #616161);
            border-radius: 4px;
            font-size: 16px;
        }
        .mcOrderToolbar .dropdown-menu {
            min-width: 155px;
            padding: 4px;
            color: inherit;
            background: var(--primaryColor, #222);
            border-color: var(--secondaryColor, #606060);
        }
        .mcOrderToolbar .dropdown-menu button {
            display: flex;
            align-items: center;
            gap: 8px;
            width: 100%;
            padding: 8px;
            border: 0;
            border-radius: 3px;
            font-size: 13px;
            background: transparent;
            color: inherit;
        }
        .mcOrderToolbar .dropdown-toggle:hover, .mcOrderToolbar .open .dropdown-toggle,
        .mcOrderToolbar .dropdown-menu button:hover, .mcOrderToolbar .dropdown-menu button:focus {
            background: color-mix(in srgb, var(--accentColor, #337ab7) 32%, transparent);
            border-color: var(--accentColorContrast, #80c7ff);
        }
        .mcSettingsHelp {
            opacity: 0.8;
            font-size: 12px;
            margin: 0;
        }
        .mcOrderList {
            list-style: none;
            padding: 0;
            margin: 0;
        }
        .mcOrderItem {
            display: flex;
            align-items: center;
            gap: 8px;
            min-height: 35px;
            padding: 0 10px;
            border-top: 1px solid color-mix(in srgb, currentColor 9%, transparent);
            cursor: grab;
        }
        .mcOrderHandle {
            flex: 0 0 22px;
            height: 30px;
            padding: 0;
            color: inherit;
            background: transparent;
            border: none;
            cursor: grab;
        }
        .mcOrderHandle::before {
            content: "";
            display: block;
            margin: auto;
            width: 12px;
            height: 18px;
            background: radial-gradient(circle, currentColor 1.5px, transparent 1.8px) 0 0 / 6px 6px;
            opacity: 0.8;
        }
        .mcOrderHandle:hover {
            color: var(--accentColorContrast, #80c7ff);
        }
        .mcOrderHandle:focus-visible {
            outline: 2px solid var(--accentColorContrast, #80c7ff);
        }
        .mcOrderPosition {
            min-width: 16px;
            text-align: center;
            opacity: 0.6;
            font-size: 12px;
            font-variant-numeric: tabular-nums;
        }
        .mcOrderIcon {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 18px;
            flex-shrink: 0;
            pointer-events: none;
        }
        .mcOrderIcon > i {
            font-size: 16px;
            line-height: 1;
            margin: 0;
            float: none;
        }
        .mcOrderIcon > svg, .mcOrderIcon > img {
            width: 16px;
            height: 16px;
            margin: 0;
            object-fit: contain;
        }
        .mcOrderLabel {
            flex: 1;
            min-width: 0;
            overflow-wrap: anywhere;
        }
        .mcOrderDragging {
            opacity: 0.5;
            background: color-mix(in srgb, var(--accentColor, #337ab7) 32%, transparent);
        }
        .mcOrderPreview {
            padding: 10px 12px 12px;
            background: color-mix(in srgb, currentColor 4%, transparent);
            font-size: 12px;
        }
        #mcOrderQuizBarPreview {
            display: flex;
            flex-wrap: wrap;
            gap: 4px;
            margin-top: 7px;
            padding: 6px;
            border-radius: 4px;
            background: rgba(0, 0, 0, 0.3);
        }
        #mcOrderQuizBarPreview > span {
            display: flex;
            align-items: center;
            justify-content: center;
            flex: 1 0 30px;
            min-height: 32px;
            border-radius: 3px;
            background: color-mix(in srgb, currentColor 10%, transparent);
        }
        .mcInfoColumns {
            align-items: stretch;
        }
        .mcInfoIdentity, .mcInfoLinks, .mcSettingsToolbar, .mcStorageActions {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 8px;
        }
        .mcInfoIdentity {
            padding: 14px;
            gap: 12px;
        }
        .mcInfoIdentity > i {
            padding: 10px;
            border-radius: 4px;
            background: color-mix(in srgb, var(--accentColor, #337ab7) 32%, transparent);
            font-size: 22px;
        }
        .mcInfoIdentity strong {
            font-size: 18px;
            font-weight: 500;
        }
        .mcInfoLinks {
            margin-left: auto;
            gap: 14px;
        }
        .mcInfoIdentity strong + div, #mcStorageConfirm > span, #mcStorageSize, .mcStorageSize {
            font-size: 12px;
            color: color-mix(in srgb, currentColor 82%, transparent);
        }
        .mcInfoColumns > .mcSettingsPanel {
            display: flex;
            flex-direction: column;
        }
        .mcInfoFields {
            display: grid;
            flex: 1;
            gap: 10px;
            padding: 10px 13px;
        }
        .mcInfoColumns label, .mcOrderToggle {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            margin: 0;
            font-weight: normal;
        }
        .mcInfoFields label {
            flex-wrap: wrap;
        }
        .mcInfoFields input {
            background: var(--primaryColor, #242424);
            color: inherit;
            border-color: var(--secondaryColor, #666);
        }
        #mcCommandPrefixInput {
            width: 50px;
            text-align: center;
        }
        #mcMalClientIdInput {
            width: 250px;
            max-width: 100%;
        }
        .mcInfoOptions label, .mcStorageEntry {
            min-height: 34px;
            padding: 5px 11px;
            border: 0;
            border-top: 1px solid color-mix(in srgb, currentColor 9%, transparent);
            cursor: pointer;
        }
        .mcInfoOptions label:hover, .mcStorageEntry:hover,
        .mcOrderItem:hover, #mcAlertsTable tbody tr:hover {
            background: color-mix(in srgb, currentColor 4%, transparent);
        }
        :is(.mcInfoOptions, .mcOrderToggle) input[type="checkbox"] {
            appearance: none;
            flex: 0 0 35px;
            width: 35px;
            height: 19px;
            margin: 0;
            padding: 3px;
            border: 0;
            border-radius: 12px;
            background: #686b6f;
            box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.1);
            cursor: pointer;
        }
        :is(.mcInfoOptions, .mcOrderToggle) input::before {
            content: "";
            display: block;
            width: 13px;
            height: 13px;
            border-radius: 50%;
            background: white;
            box-shadow: 0 1px 2px rgba(0, 0, 0, 0.3);
        }
        :is(.mcInfoOptions, .mcOrderToggle) input:checked {
            background: var(--accentColor, #337ab7);
        }
        :is(.mcInfoOptions, .mcOrderToggle) input:checked::before {
            margin-left: auto;
        }
        :is(.mcInfoOptions, .mcOrderToggle) input:hover, :is(.mcInfoOptions, .mcOrderToggle) input:focus-visible, .mcStorageEntry:focus-visible {
            outline: 2px solid var(--accentColorContrast, #80c7ff);
        }
        #mcStorageContainer [hidden] {
            display: none;
        }
        .mcSettingsToolbar > p {
            margin: 0;
        }
        .mcSettingsToolbar {
            justify-content: space-between;
        }
        #mcStorageDelete {
            flex: 0 0 28px;
            align-self: stretch;
            margin: -7px -6px -7px -2px;
        }
        #mcStorageSummary, #mcStorageSize, .mcStorageSize {
            font-variant-numeric: tabular-nums;
        }
        .mcStorageBrowser {
            display: grid;
            gap: 12px;
            grid-template-columns: minmax(0, 4fr) minmax(0, 5fr);
            align-items: start;
            --mcStorageHeight: clamp(220px, 46dvh, 460px);
        }
        .mcStorageBrowser:has(#mcStorageValue[hidden]) {
            grid-template-columns: minmax(0, 1fr);
        }
        #mcStorageList, #mcStoragePreview {
            overflow: auto;
            max-height: var(--mcStorageHeight);
        }
        .mcStorageEntry {
            display: flex;
            align-items: center;
            gap: 8px;
            width: 100%;
            color: inherit;
            background: transparent;
            text-align: left;
        }
        .mcStorageEntry:focus-visible {
            outline-offset: -2px;
        }
        .mcStorageEntry.selected {
            background: color-mix(in srgb, var(--accentColor, #337ab7) 32%, transparent);
            box-shadow: inset 3px 0 var(--accentColorContrast, #80c7ff);
        }
        .mcStorageEntry span, #mcStorageKey {
            overflow-wrap: anywhere;
        }
        #mcStorageSize, .mcStorageSize {
            margin-left: auto;
            white-space: nowrap;
        }
        #mcStorageHint, .mcStorageBrowser .mcSettingsToolbar, #mcStorageList:not(:has(button)) {
            padding: 12px;
        }
        #mcStoragePreview {
            padding: 12px;
            margin: 0;
            border: 0;
            border-radius: 0;
            background: rgba(0, 0, 0, 0.22);
            color: var(--accentColorContrast, #b5ddff);
            white-space: pre-wrap;
            overflow-wrap: anywhere;
            word-break: normal;
        }
        @media (max-width: 620px) {
            .mcStorageBrowser {
                grid-template-columns: minmax(0, 1fr);
            }
            #mcStorageList {
                max-height: 200px;
            }
        }
    `;
    if (backgroundURL) css += `
        #loadingScreen, #gameContainer {
            background-image: url("${backgroundURL}");
        }
        #gameChatPage .col-xs-9 {
            background-image: none;
        }
    `;
    if (hidePlayers) css += `
        .gcUserName:not(.self) {
            display: none;
        }
        .chatBadges:has(+ .gcUserName:not(.self)) {
            display: none;
        }
    `;
    if (videoBlur != null) css += `
        .qpVideoPlayer.blurVideo {
            filter: blur(${videoBlur}px);
        }
    `;
    if (videoCrop != null && videoScale != null) css += `
        .qpVideoPlayer.tinyVideo {
            clip-path: inset(${(100 - videoCrop) / 2}%);
            transform-origin: center center;
            transform: scale(${videoScale});
        }
    `;
    else if (videoCrop != null) css += `
        .qpVideoPlayer.tinyVideo {
            clip-path: inset(${(100 - videoCrop) / 2}%);
        }
    `;
    else if (videoScale != null) css += `
        .qpVideoPlayer.tinyVideo {
            transform-origin: center center;
            transform: scale(${videoScale});
        }
    `;
    if (videoCrop === 100) css += `
        .tinyModeVideoHider {
            clip-path: none;
            opacity: 0;
        }
    `;
    else if (videoCrop != null) {
        const a = (100 - videoCrop) / 2;
        const b = (100 + videoCrop) / 2;
        css += `
            .tinyModeVideoHider {
                clip-path: polygon(0% 0%, 0% 110%, ${a}% 110%, ${a}% ${a}%, ${b}% ${a}%, ${b}% ${b}%, ${a}% ${b}%, ${a}% 110%, 110% 110%, 110% 0%);
            }
        `;
    }
    let style = document.getElementById("megaCommandsStyle");
    if (!style) {
        style = document.createElement("style");
        style.id = "megaCommandsStyle";
        document.head.appendChild(style);
    }
    style.textContent = css.trim();
}

startScript();
