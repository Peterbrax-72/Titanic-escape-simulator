// What the player has done across the whole voyage: side missions, supplies, decisions and the ending they lead to.
export const MISSIONS = [
  { id: 'nia', deck: 0, text: 'Locate Nia, missing from the third-class list' },
  { id: 'stores', deck: 1, text: 'Recover the three emergency supply crates in the hold' },
  { id: 'family', deck: 2, text: 'Reunite Tom with his mother on the balcony' },
  { id: 'sam', deck: 3, text: 'Locate Sam, missing from his cabin' },
  { id: 'manifest', deck: 3, text: 'Recover the passenger manifest for the officers' },
  { id: 'davits', deck: 4, text: 'Assist the crew: wind both lifeboat winches' },
  { id: 'flotsam', deck: 5, text: 'Collect four supply crates from the water' },
];
export const fresh = () => ({ done: [], taken: [], supplies: 0, choices: {} });
export const clone = (s) => ({ done: [...s.done], taken: [...s.taken], supplies: s.supplies, choices: { ...s.choices } });

export const CHOICES = {
  boat: { title: 'Last call', text: 'The boat is ready to lower. Voices are still calling from the stern.', options: [
    ['wait', 'Hold the boat and fetch them', 'Three more passengers climb in. You are soaked through.'],
    ['now', 'Lower away now', 'The boat drops clear of the ship while it still can.']] },
  rations: { title: 'Rations', text: 'There is less food than there are people. How do you hand it out?', options: [
    ['share', 'Share it equally', 'Everyone eats a little. Nobody argues tonight.'],
    ['hoard', 'Keep a reserve for yourself and the crew', 'The crew stay strong. Some passengers will not forget it.']] },
  signal: { title: 'The transmitter', text: 'The battery is weak. What do you send?', options: [
    ['names', 'Read out every survivor’s name', 'It drains the battery, but families ashore will hear them.'],
    ['mayday', 'Send a short mayday and save power', 'The signal is brief, strong and clear.']] },
};

export function ending(story, saved) {
  const done = story.done.length, c = story.choices;
  // only speak of the decisions that were actually faced
  const lines = [
    { wait: 'The stragglers you waited for are alive because of you.', now: 'You still hear the voices from the stern of the Meridian.' }[c.boat],
    { share: 'On the island they say you went hungry with everyone else.', hoard: 'The reserve you kept is still talked about, not kindly.' }[c.rations],
    { names: 'Families heard the names on the wireless before the rescue ship docked.', mayday: 'Your mayday was short, and it was enough.' }[c.signal],
  ].filter(Boolean);
  let title;
  if (saved >= 28 && done >= 6 && c.boat === 'wait' && c.rations === 'share') title = 'Ending 1 of 4 · The Heart of the Meridian';
  else if (done >= 4 && saved >= 22) title = 'Ending 2 of 4 · A Crew to be Proud of';
  else if (c.boat === 'now' && done < 3) title = 'Ending 4 of 4 · What the Sea Kept';
  else title = 'Ending 3 of 4 · Brought Home';
  return { title, text: `${saved} people are aboard the rescue ship. Missions completed: ${done} of ${MISSIONS.length}. ${lines.join(' ')}` };
}
