import { loadContent } from "../engine/data/load";
import elements from "./elements.json";
import families from "./families.json";
import statuses from "./statuses.json";
import skills from "./skills.json";
import traits from "./traits.json";
import items from "./items.json";
import species from "./species.json";
import areas from "./areas.json";
import tourneys from "./tourneys.json";
import recipes from "./recipes.json";
import unlocks from "./unlocks.json";

export const rawContent = { elements, families, statuses, skills, traits, items, species, areas, tourneys, recipes, unlocks };

/** The validated game content. Importing this throws at startup if any content is broken. */
export const content = loadContent(rawContent);
