import { loadContent } from "../engine/data/load";
import elements from "./elements.json";
import families from "./families.json";
import statuses from "./statuses.json";
import skills from "./skills.json";
import traits from "./traits.json";
import items from "./items.json";
import sodaPop from "./species/soda-pop.json";
import snackAisle from "./species/snack-aisle.json";
import junkDrawer from "./species/junk-drawer.json";
import backyard from "./species/backyard.json";
import critters from "./species/critters.json";
import hometown from "./species/hometown.json";
import roadTrip from "./species/road-trip.json";
import weather from "./species/weather.json";
import folklore from "./species/folklore.json";
import garage from "./species/garage.json";
import subway from "./species/subway.json";
import bodega from "./species/bodega.json";
import countyRoad from "./species/county-road.json";
import stormCellar from "./species/storm-cellar.json";
import driveIn from "./species/drive-in.json";
import videoRental from "./species/video-rental.json";
import roadsideLegends from "./species/roadside-legends.json";
import stargazing from "./species/stargazing.json";
import scienceFair from "./species/science-fair.json";
import spaceAgeMythics from "./species/space-age-mythics.json";
import summerCamp from "./species/summer-camp.json";
import jubileeMythics from "./species/jubilee-mythics.json";
import areas from "./areas.json";
import tourneys from "./tourneys.json";
import recipes from "./recipes.json";
import specialRecipes from "./special-recipes.json";
import tripleRecipes from "./triple-recipes.json";
import unlocks from "./unlocks.json";
import fusionChart from "./fusion-chart.json";
import bingo from "./bingo.json";
import crafting from "./crafting.json";
import quests from "./quests.json";
import expeditions from "./expeditions.json";
import weatherList from "./weather.json";
import terrains from "./terrains.json";
import gearSets from "./gear-sets.json";
import events from "./events.json";
import dens from "./dens.json";
import cups from "./cups.json";

/** Species live in one file per family; add new family files here (scripts run under tsx, so no glob imports). */
const species = [...sodaPop, ...snackAisle, ...junkDrawer, ...backyard, ...critters, ...hometown, ...roadTrip, ...weather, ...folklore, ...garage, ...subway, ...bodega, ...countyRoad, ...stormCellar, ...driveIn, ...videoRental, ...roadsideLegends, ...stargazing, ...scienceFair, ...spaceAgeMythics, ...summerCamp, ...jubileeMythics];

export const rawContent = { elements, families, statuses, skills, traits, items, species, areas, tourneys, recipes, specialRecipes, tripleRecipes, unlocks, fusionChart, bingo, crafting, quests, expeditions, weather: weatherList, terrains, gearSets, events, dens, cups };

/** The validated game content. Importing this throws at startup if any content is broken. */
export const content = loadContent(rawContent);
