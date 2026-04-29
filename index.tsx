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

let isToggling = false;
let lastToggleTime = 0;
const TOGGLE_COOLDOWN = 1000;

function compareVersions(v1: string, v2: string): number {
    const clean = (v: string) => v.replace(/[^0-9.]/g, '').split('.').map(n => parseInt(n) || 0);
    const p1 = clean(v1);
    const p2 = clean(v2);
    const max = Math.max(p1.length, p2.length);
    for (let i = 0; i < max; i++) {
        if ((p1[i] || 0) > (p2[i] || 0)) return 1;
        if ((p1[i] || 0) < (p2[i] || 0)) return -1;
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
        const latestVersion = (data.tag_name || data.name || "").replace(/^v/i, '').trim();
        if (latestVersion && compareVersions(latestVersion, PLUGIN_VERSION) > 0 && lastDismissed !== latestVersion) {
            showUpdateModal(latestVersion, data.body || "No release notes available.");
        }
    } catch (e) {
        console.warn("[FakeDeafen] Update check failed:", e);
    }
}

const UpdateModal = (props: ModalProps & { version: string; releaseNotes: string }) => {
    const { version, releaseNotes, ...modalProps } = props;
    return (
        <ModalRoot {...modalProps}>
            <ModalHeader>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }}>
                    <span style={{ color: "#fff", fontSize: "20px", fontWeight: 600 }}>FakeDeafen Update</span>
                    <span style={{ background: "var(--text-positive)", color: "white", padding: "4px 10px", borderRadius: "12px", fontSize: "12px" }}>v{version}</span>
                </div>
            </ModalHeader>
            <ModalContent>
                <div style={{ padding: "16px", color: "var(--text-normal)", whiteSpace: "pre-wrap" }}>
                    {releaseNotes.replace(/#{1,6}\s/g, '').substring(0, 500)}
                </div>
            </ModalContent>
            <ModalFooter>
                <Button color={Button.Colors.PRIMARY} onClick={() => props.onClose()}>Later</Button>
                <Button color={Button.Colors.GREEN} onClick={() => window.open(GITHUB_RELEASE_URL, '_blank')}>Update Now</Button>
            </ModalFooter>
        </ModalRoot>
    );
};

function showUpdateModal(version: string, releaseNotes: string) {
    openModal((modalProps: ModalProps) => (
        <UpdateModal {...modalProps} version={version} releaseNotes={releaseNotes} />
    ));
}

const VersionDisplay = () => (
    <div style={{ padding: "16px", background: "var(--background-secondary)", borderRadius: "8px" }}>
        <div style={{ fontWeight: 700, color: "#fff" }}>FakeDeafen</div>
        <div style={{ fontSize: "12px", color: "var(--text-muted)" }}>Current Version: v{PLUGIN_VERSION}</div>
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
    fakeDeafen: { type: OptionType.BOOLEAN, description: "Fake Deafen Status", default: false, hidden: true },
    keybind: { type: OptionType.COMPONENT, description: "Toggle Keybind", component: (props) => <KeybindRecorder {...props} /> }
});

function toggleFakeDeafen() {
    const now = Date.now();
    if (isToggling || (now - lastToggleTime < TOGGLE_COOLDOWN)) return;
    if (!SelectedChannelStore.getVoiceChannelId()) return;

    isToggling = true;
    lastToggleTime = now;
    settings.store.fakeDeafen = !settings.store.fakeDeafen;

    try {
        MediaEngineActions.toggleSelfDeaf();
        const jitter = Math.floor(Math.random() * 90) + 70;
        setTimeout(() => {
            try { MediaEngineActions.toggleSelfDeaf(); } finally { isToggling = false; }
        }, jitter);
    } catch { isToggling = false; }
}

function handleKeyDown(e: KeyboardEvent) {
    const kb = settings.store.keybind;
    if (!kb) return;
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
                    disabled={!SelectedChannelStore.getVoiceChannelId()}
                    action={toggleFakeDeafen}
                />
            );
        }
    },
    start() {
        document.addEventListener("keydown", handleKeyDown);
        setTimeout(() => checkForUpdates(), 10000);
    },
    stop() {
        document.removeEventListener("keydown", handleKeyDown);
        settings.store.fakeDeafen = false;
    },
    isFakeDeafen() {
        return settings.store.fakeDeafen;
    }
});