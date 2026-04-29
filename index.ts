import { DataStore } from "@api/index";
import { definePluginSettings } from "@api/Settings";
import { ModalContent, ModalFooter, ModalHeader, ModalProps, ModalRoot, openModal } from "@utils/modal";
import definePlugin, { OptionType } from "@utils/types";
import { findByPropsLazy, findStoreLazy } from "@webpack";
import { Button, Menu, React } from "@webpack/common";

const MediaEngineActions = findByPropsLazy("toggleSelfMute");
const SelectedChannelStore = findStoreLazy("SelectedChannelStore");

const PLUGIN_VERSION = "1.0.1";
const GITHUB_REPO = "BlockTol/Discord-Fake-Deafen";
const UPDATE_CHECK_URL = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
const GITHUB_RELEASE_URL = `https://github.com/${GITHUB_REPO}/releases/latest`;
const UPDATE_CHECK_ENABLED = true;

// Safety variables
let isToggling = false;
let lastToggleTime = 0;
const TOGGLE_COOLDOWN = 1000; // 1 second safety buffer

function compareVersions(v1: string, v2: string): number {
    const clean1 = v1.replace(/[^0-9.]/g, '');
    const clean2 = v2.replace(/[^0-9.]/g, '');
    const parts1 = clean1.split('.').map(n => parseInt(n) || 0);
    const parts2 = clean2.split('.').map(n => parseInt(n) || 0);
    const maxLength = Math.max(parts1.length, parts2.length);
    for (let i = 0; i < maxLength; i++) {
        const num1 = parts1[i] || 0;
        const num2 = parts2[i] || 0;
        if (num1 > num2) return 1;
        if (num1 < num2) return -1;
    }
    return 0;
}

async function checkForUpdates(): Promise<void> {
    if (!UPDATE_CHECK_ENABLED) return;
    try {
        const lastDismissed = await DataStore.get("FakeDeafen-dismissed-version") as string | undefined;
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000);
        const response = await fetch(UPDATE_CHECK_URL, {
            signal: controller.signal,
            headers: { 'Accept': 'application/vnd.github.v3+json' }
        });
        clearTimeout(timeoutId);
        if (!response.ok) return;
        const data = await response.json();
        let latestVersion = (data.tag_name || data.name || "").replace(/^v/i, '').trim();
        if (!latestVersion) return;
        if (compareVersions(latestVersion, PLUGIN_VERSION) > 0 && lastDismissed !== latestVersion) {
            showUpdateModal(latestVersion, data.body || "No release notes available.");
        }
    } catch (e) {
        console.warn("[FakeDeafen] Update check failed:", e);
    }
}

const UpdateModal = ({ props, version, releaseNotes }: { props: ModalProps; version: string; releaseNotes: string; }) => {
    const cleanNotes = releaseNotes.replace(/#{1,6}\s/g, '').substring(0, 500);
    return (
        <ModalRoot {...props}>
            <ModalHeader>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }}>
                    <span style={{ color: "#fff", fontSize: "20px", fontWeight: 600 }}>FakeDeafen Update</span>
                    <span style={{ background: "var(--text-positive)", color: "white", padding: "4px 10px", borderRadius: "12px", fontSize: "12px" }}>v{version}</span>
                </div>
            </ModalHeader>
            <ModalContent><div style={{ padding: "16px", color: "var(--text-normal)" }}>{cleanNotes}</div></ModalContent>
            <ModalFooter>
                <Button color={Button.Colors.PRIMARY} onClick={() => props.onClose()}>Later</Button>
                <Button color={Button.Colors.GREEN} onClick={() => window.open(GITHUB_RELEASE_URL, '_blank')}>Update</Button>
            </ModalFooter>
        </ModalRoot>
    );
};

function showUpdateModal(version: string, releaseNotes: string) {
    openModal((modalProps: ModalProps) => <UpdateModal props={modalProps} version={version} releaseNotes={releaseNotes} />);
}

const VersionDisplay = () => (
    <div style={{ padding: "16px", background: "var(--background-secondary)", borderRadius: "8px" }}>
        <div style={{ fontWeight: 700 }}>FakeDeafen</div>
        <div style={{ fontSize: "12px", color: "var(--text-muted)" }}>Version: {PLUGIN_VERSION}</div>
    </div>
);

function KeybindRecorder({ setValue }: { setValue: (v: string) => void }) {
    const [recording, setRecording] = React.useState(false);
    const [keybind, setKeybind] = React.useState(settings.store.keybind || "");

    React.useEffect(() => {
        if (!recording) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") return setRecording(false);
            if (["Control", "Shift", "Alt", "Meta"].includes(e.key)) return;
            const combo = [...(e.ctrlKey ? ["Ctrl"] : []), ...(e.shiftKey ? ["Shift"] : []), ...(e.altKey ? ["Alt"] : []), e.key.toUpperCase()].join("+");
            setKeybind(combo); setValue(combo); setRecording(false);
        };
        document.addEventListener("keydown", onKeyDown, true);
        return () => document.removeEventListener("keydown", onKeyDown, true);
    }, [recording]);

    return (
        <Button onClick={() => setRecording(!recording)} color={recording ? Button.Colors.RED : Button.Colors.BRAND}>
            {recording ? "Recording..." : keybind || "Set Keybind"}
        </Button>
    );
}

const settings = definePluginSettings({
    versionInfo: { type: OptionType.COMPONENT, description: "", component: VersionDisplay },
    fakeDeafen: { type: OptionType.BOOLEAN, description: "Fake Deafen", default: false, hidden: true },
    keybind: { type: OptionType.COMPONENT, description: "Toggle Keybind", component: (props) => <KeybindRecorder {...props} /> }
});

function isInVoiceChannel(): boolean {
    return !!SelectedChannelStore.getVoiceChannelId();
}

function toggleFakeDeafen() {
    const now = Date.now();
    if (isToggling || (now - lastToggleTime < TOGGLE_COOLDOWN)) return;

    isToggling = true;
    lastToggleTime = now;
    settings.store.fakeDeafen = !settings.store.fakeDeafen;

    try {
        // First toggle to trigger voice state update
        MediaEngineActions.toggleSelfDeaf();
        
        // Randomize delay (70ms - 160ms) to bypass basic pattern detection
        const jitter = Math.floor(Math.random() * 90) + 70;

        setTimeout(() => {
            try {
                MediaEngineActions.toggleSelfDeaf();
            } finally {
                isToggling = false;
            }
        }, jitter);
    } catch {
        isToggling = false;
    }
}

function handleKeyDown(e: KeyboardEvent) {
    const kb = settings.store.keybind;
    if (!kb || !isInVoiceChannel()) return;
    const parts = kb.split("+");
    const key = parts.pop();
    if (e.key.toUpperCase() === key && 
        e.ctrlKey === parts.includes("Ctrl") && 
        e.shiftKey === parts.includes("Shift") && 
        e.altKey === parts.includes("Alt")) {
        e.preventDefault();
        toggleFakeDeafen();
    }
}

export default definePlugin({
    name: "FakeDeafen",
    description: "Fake your deafen status to others safely.",
    authors: [{ id: 1449096170646536233n, name: "Block" }],
    settings,
    patches: [{
        find: ".setSelfMute(this.selfMute",
        replacement: [{
            match: /\.setSelfDeafen\((.+?)\)/g,
            replace: ".setSelfDeafen($self.isFakeDeafen()?false:$1)"
        }]
    }],
    contextMenus: {
        "audio-device-context"(children) {
            children.push(
                <Menu.MenuSeparator />,
                <Menu.MenuCheckboxItem
                    id="vc-fake-deafen"
                    label="Fake Deafen"
                    checked={settings.store.fakeDeafen}
                    disabled={!isInVoiceChannel()}
                    action={toggleFakeDeafen}
                />
            );
        }
    },
    start() {
        document.addEventListener("keydown", handleKeyDown);
        setTimeout(() => checkForUpdates(), 10000); // Wait 10s after startup to check updates
    },
    stop() {
        document.removeEventListener("keydown", handleKeyDown);
        settings.store.fakeDeafen = false; // Reset on stop for safety
    },
    isFakeDeafen() {
        return settings.store.fakeDeafen;
    }
});