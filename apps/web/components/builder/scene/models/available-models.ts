// modelKeys that have a real Blender export at /models/flower_<modelKey>.glb (docs/SPEC.md §7).
// Empty until M6: every flower uses its procedural placeholder. The Blender export script adds a
// key here when it writes the .glb, and the scene picks the file up without other code changes.
export const AVAILABLE_MODELS: ReadonlySet<string> = new Set<string>([]);
