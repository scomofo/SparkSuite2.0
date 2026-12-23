import { create } from "zustand";
import {
  advanceLearning,
  assistLearning,
  answerLearning,
  beginLearning,
  beginLessonPractice,
  emptyLearning,
  finishLearning,
  LEARNING_KEY,
  loadLearning,
  saveLearning,
  updateLessonPractice,
  configureLearning,
  type PracticeAction,
  type LearningState,
} from "@/lib/spark/learning";
import { beginMilestone, updateMilestone, type MilestoneAction } from "@/lib/spark/milestones";
import type { InstrumentId } from "@/lib/spark/instruments";
import type { LearningProfile } from "@/lib/spark/learning-profile";
import { recordPractice } from "@/lib/spark/activity";
import { localDayKey } from "@/lib/utils";

type LearningStore = {
  data: LearningState;
  hydrated: boolean;
  storageOk: boolean;
  saving: boolean;
  hydrate: () => void;
  reloadFromStorage: () => void;
  refreshFromStorage: () => void;
  hasUnsavedChanges: () => boolean;
  waitForCurrentSave: () => Promise<void>;
  begin: (id: string) => void;
  advance: (id: string) => void;
  answer: (id: string, answer: number) => void;
  finish: (id: string) => void;
  assist: (id: string) => void;
  setPace: (pace: LearningState["pace"], instrument?: InstrumentId) => void;
  configure: (instrument: InstrumentId, profile: LearningProfile) => void;
  skipSetup: (instrument: InstrumentId) => void;
  beginMilestone: (instrument: InstrumentId) => void;
  milestoneAction: (instrument: InstrumentId, action: MilestoneAction) => void;
  beginPractice: (id: string) => void;
  practiceAction: (id: string, action: PracticeAction) => void;
  confirmLoopPractice: (instrument: InstrumentId, date: string) => void;
};

export const useLearning = create<LearningStore>((set, get) => {
  type Change = (data: LearningState) => LearningState;
  const pending: Change[] = [];
  let draft: LearningState | undefined;
  let waitingForLock = false;
  let currentSave = Promise.resolve();

  // Reapply local actions to the current shared snapshot. A tab must never replace
  // another tab's lessons with the older copy it originally hydrated.
  function reconcile(write: boolean) {
    const stored = loadLearning();
    if (!stored.storageOk) {
      set({ data: draft ?? get().data, saving: false, storageOk: false });
      return;
    }
    const data = pending.reduce((state, change) => change(state), stored.data);
    if (write && pending.length) {
      const saved = data === stored.data || saveLearning(data);
      if (saved) pending.length = 0;
      draft = saved ? undefined : data;
      set({ data, saving: false, storageOk: saved });
    } else if (pending.length) {
      draft = data;
      if (!get().saving) set({ data });
    } else {
      set({ data, storageOk: true });
    }
  }

  function update(change: Change, previewInput = false) {
    if (!get().hydrated) return;
    const current = draft ?? get().data;
    const data = change(current);
    if (data !== current) {
      pending.push(change);
      draft = data;
    }
    if (!pending.length) return;
    if (!globalThis.navigator?.locks) {
      reconcile(true);
      return;
    }
    // Controlled inputs need the selected value during their change event. Apply
    // only this form edit to the visible state, keeping any queued step private.
    if (previewInput && data !== current) {
      const visible = get().data;
      set({ data: visible === current ? data : change(visible), saving: true });
    }
    if (waitingForLock) return;
    waitingForLock = true;
    if (!get().saving) set({ saving: true });
    function flush() {
      waitingForLock = false;
      if (pending.length) reconcile(true);
    }
    // A lock makes a whole read / apply / write atomic across participating tabs.
    // Some embedded browsers expose Web Locks but reject requests.
    currentSave = navigator.locks.request(LEARNING_KEY, flush).catch(flush);
  }
  return {
    data: emptyLearning(),
    hydrated: false,
    storageOk: true,
    saving: false,
    hydrate: () => {
      if (!get().hydrated) set({ ...loadLearning(), hydrated: true });
    },
    reloadFromStorage: () => {
      // A profile restore or explicit removal supersedes any old unsaved actions.
      const stored = loadLearning();
      if (stored.storageOk) {
        pending.length = 0;
        draft = undefined;
        set({ ...stored, hydrated: true, saving: false });
      } else set({ storageOk: false });
    },
    refreshFromStorage: () => reconcile(false),
    hasUnsavedChanges: () => pending.length > 0,
    waitForCurrentSave: () => currentSave,
    begin: (id) => update((data) => beginLearning(data, id)),
    advance: (id) => {
      const expectedStep = get().data.records[id]?.step;
      const today = localDayKey();
      update((data) => data.records[id]?.step === expectedStep ? advanceLearning(data, id, today) : data);
    },
    answer: (id, answer) => update((data) => answerLearning(data, id, answer), true),
    assist: (id) => update((data) => assistLearning(data, id)),
    finish: (id) => update((data) => finishLearning(data, id)),
    setPace: (pace, instrument) =>
      update((data) => {
        const profile = instrument ? data.profiles[instrument] : undefined;
        const next =
          profile && instrument
            ? configureLearning(data, instrument, {
                ...profile,
                minutes: pace === "step" ? 2 : profile.minutes === 10 ? 10 : 5,
              })
            : data;
        return { ...next, pace };
      }, true),
    configure: (instrument, profile) =>
      update((data) => configureLearning(data, instrument, profile)),
    skipSetup: (instrument) =>
      update((data) => ({ ...data, skippedSetup: { ...data.skippedSetup, [instrument]: true } })),
    beginMilestone: (instrument) => update((data) => beginMilestone(data, instrument)),
    milestoneAction: (instrument, action) => {
      const today = localDayKey();
      update(
        (data) => updateMilestone(data, instrument, action, today),
        action.type === "settings" || action.type === "reflect" || action.type === "note",
      );
    },
    beginPractice: (id) => update((data) => beginLessonPractice(data, id)),
    practiceAction: (id, action) => {
      const today = localDayKey();
      update(
        (data) => updateLessonPractice(data, id, action, today),
        ["tempo", "guide", "reflect", "retry-focus", "project-choice"].includes(action.type),
      );
    },
    confirmLoopPractice: (instrument, date) =>
      update((data) => recordPractice(data, instrument, "loop", date)),
  };
});
