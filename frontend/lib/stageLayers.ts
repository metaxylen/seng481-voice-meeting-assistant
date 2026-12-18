// The two stacked video layers of the stage (T-51): the new person's video loads on the hidden
// layer and is shown only after its first frame played, then fades in over the old one, so the
// stage never shows a black box. Pure, so the order of events is tested without a browser.

export type LayerSlot = "a" | "b";

export type LayerTarget = {
  /** Participant id. */
  key: string;
  stream: MediaStream;
  name: string;
  language: string;
};

/** A target placed on a layer; `seq` changes whenever a layer is loaded afresh (a new video element). */
export type Layer = LayerTarget & { seq: number };

export type LayersState = {
  a: Layer | null;
  b: Layer | null;
  /** Counts placements, so a layer loaded again gets a new `seq`. */
  seq: number;
  /** The layer on screen (its first frame has played). */
  front: LayerSlot | null;
  /** The layer that is fading out underneath; removed by `settled`. */
  leaving: LayerSlot | null;
};

export type LayersAction =
  | { type: "target"; target: LayerTarget | null }
  | { type: "played"; slot: LayerSlot }
  | { type: "settled" };

export const initialLayers: LayersState = { a: null, b: null, seq: 0, front: null, leaving: null };

const other = (slot: LayerSlot): LayerSlot => (slot === "a" ? "b" : "a");

export function sameTarget(x: LayerTarget | null, y: LayerTarget | null): boolean {
  if (x === y) return true;
  if (!x || !y) return false;
  return x.key === y.key && x.stream === y.stream && x.name === y.name && x.language === y.language;
}

export function layersReducer(state: LayersState, action: LayersAction): LayersState {
  switch (action.type) {
    case "target": {
      const { target } = action;
      if (!target) {
        // Nobody to show: fade the visible layer out, drop a layer that never played at once.
        if (state.front === null) return state.a || state.b ? initialLayers : state;
        return { ...state, front: null, leaving: state.front };
      }
      const front = state.front;
      if (front && state[front]?.key === target.key) {
        // Same person: a new stream object (the connection was rebuilt) or a new label.
        const waiting = other(front);
        const kept = { ...target, seq: (state[front] as Layer).seq };
        if (state.leaving === waiting) return { ...state, [front]: kept };
        return { ...state, [front]: kept, [waiting]: null };
      }
      // Someone else: load on the layer that is not on screen. A layer still fading out is
      // reused only when nothing else is free, so the old video stays under the fade.
      const slot: LayerSlot = front ? other(front) : "a";
      const current = state[slot];
      if (current && state.leaving !== slot && sameTarget(current, target)) return state;
      const seq = state.seq + 1;
      return {
        ...state,
        seq,
        [slot]: { ...target, seq },
        leaving: state.leaving === slot ? null : state.leaving,
      };
    }
    case "played": {
      if (!state[action.slot] || state.front === action.slot) return state;
      return { ...state, front: action.slot, leaving: state.front };
    }
    case "settled": {
      if (state.front === null) return state.leaving === null ? state : initialLayers;
      if (state.leaving === null) return state;
      return { ...state, [state.leaving]: null, leaving: null };
    }
  }
}

/** True while something is visible (or fading out): the stage lays out the video box. */
export function layersShown(state: LayersState): boolean {
  return state.front !== null || state.leaving !== null;
}
