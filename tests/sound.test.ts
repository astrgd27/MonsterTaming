import { blipForFeed } from "../src/ui/sound";
import { getPrefs } from "../src/ui/prefs";

describe("sound effects", () => {
  it("are off by default", () => {
    expect(getPrefs().sound).toBe(false);
  });

  it("pick a blip only for new feed entries, tames first", () => {
    const old = [{ at: 10, text: "Fizzlet reached level 3." }];
    expect(blipForFeed(old, old)).toBeNull();
    expect(blipForFeed(old, [{ at: 20, text: "Fizzlet reached level 4." }, ...old])).toBe("level");
    expect(blipForFeed(old, [{ at: 20, text: "Fizzlet reached level 4." }, { at: 20, text: "A wild Capsule (Lv 2) joined your ranch." }, ...old])).toBe("tame");
    expect(blipForFeed([{ at: 10, text: "x" }], [{ at: 10, text: "A wild Capsule (Lv 2) joined your ranch." }, { at: 10, text: "x" }])).toBe("tame");
  });
});
