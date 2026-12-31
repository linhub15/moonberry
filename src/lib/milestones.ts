function stage(months: number, observations: Record<number, string>) {
  return {
    months,
    source: `https://www.cdc.gov/act-early/milestones/${months === 12 ? "1-year" : months + "-months"}.html`,
    items: Object.entries(observations).map(([key, title]) => ({
      id: "babe0000-0000-8000-8000-" + key.padStart(12, "0"),
      title,
    })),
  };
}

export const milestones = [
  stage(2, {
    201: "Settles when you talk or pick them up",
    202: "Looks at your face",
    203: "Looks happy when you come close",
    204: "Smiles back when you smile or talk",
    205: "Makes little sounds besides crying",
    206: "Responds to a loud noise",
    207: "Follows you with their eyes as you move",
    208: "Studies a toy for a few seconds",
    209: "Lifts their head during tummy time",
    210: "Moves all four limbs",
    211: "Uncurls their fingers for a moment",
  }),
  stage(4, {
    401: "Starts a smile to catch your eye",
    402: "Chuckles when you try to make them laugh",
    403: "Uses looks, sounds or movement to keep your attention",
    404: "Coos with long vowel sounds",
    405: "Answers your voice with sounds",
    406: "Turns to face your voice",
    407: "Opens their mouth at the sight of a feed when hungry",
    408: "Studies their own hands",
    409: "Keeps their head steady when held upright",
    410: "Grips a toy placed in their hand",
    411: "Swats at toys",
    412: "Brings a hand to their mouth",
    413: "Props up on forearms during tummy time",
  }),
  stage(6, {
    601: "Recognizes people they see often",
    602: "Enjoys seeing their reflection",
    603: "Laughs out loud",
    604: "Trades sounds back and forth with you",
    605: "Blows raspberries with their tongue",
    606: "Lets out squeals",
    607: "Explores objects with their mouth",
    608: "Reaches out to grab a favourite toy",
    609: "Presses lips together when finished eating",
    610: "Rolls onto their back from their tummy",
    611: "Straightens their arms to push up during tummy time",
    612: "Uses their hands for balance while sitting",
  }),
  stage(9, {
    901: "Seems wary around unfamiliar people",
    902: "Shows different feelings through facial expressions",
    903: "Looks over when you say their name",
    904: "Notices when you leave and looks, reaches or cries",
    905: "Grins or laughs during peekaboo",
    906: "Babbles repeated sounds like ba-ba-ba",
    907: "Reaches up for you to pick them up",
    908: "Searches for a toy that fell out of view",
    909: "Knocks two objects together",
    910: "Gets into a sitting position on their own",
    911: "Passes a toy between hands",
    912: "Draws food closer with their fingers",
    913: "Stays seated without help",
  }),
  stage(12, {
    1201: "Joins in a game like pat-a-cake",
    1202: "Waves when someone leaves",
    1203: "Uses a special name for a parent",
    1204: "Pauses or stops when you say no",
    1205: "Drops an object into a container",
    1206: "Searches for a toy they watched you hide",
    1207: "Pulls themselves upright to stand",
    1208: "Takes steps while holding onto furniture",
    1209: "Sips from an open cup you hold",
    1210: "Grasps small items with thumb and index finger",
  }),
] as const;

export function milestoneStage(ageMonths: number) {
  return milestones.find((stage) => stage.months >= ageMonths) ?? milestones[4];
}
