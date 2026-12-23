/* Everything the Manual says.

   One rule, enforced by test/script.test.ts: until the box is placed inside itself, the Manual does not
   say I, me, my, mine, we, us or our. It says "the manual". Nobody points this out.

   Each entry is a short run of lines. A line's recording is assets/voice/<key>.<n>.mp3 */

export const SCRIPT: Record<string, string[]> = {
  /* --------------------------------------------------------------- I. Pulse */
  open: ['Page one.', 'There is ore. There is a quota. Between them, there is nothing.', 'Please fix that.'],
  'between.drill': ['The drill goes on the ore. The ore does not mind.'],
  'between.furnace': ['The furnace goes anywhere you like. The manual recommends somewhere.'],
  'between.line': ['Now draw a line from one to the other. With your finger, or whatever you have.'],
  'between.good': ['Good. Ore in. Ingot out. Thirty a minute, if nothing is in the way.'],
  'between.bell': ['And the last line goes to the bell.'],
  'between.oh': ['Oh.', 'The manual does not mention that it makes a sound.'],
  'between.done': ['Six strokes to a turn. The shape has closed. Page one is finished.', 'The grass is new, too.'],
  'three-two.in': [
    'Page two. A press takes three ingots and gives back two plates.',
    'Nobody has ever found the missing one. It is in the plates.',
  ],
  'three-two.done': ['Listen to the two of them. Three against two.', "That is not noise. It has a name, but it isn't in here."],
  'ninety.in': [
    'A mill draws an ingot out into a rod. A lathe cuts a rod into three screws.',
    'Ninety screws a minute. The belt carries sixty.',
    'The manual would like to draw your attention to this.',
  ],
  'ninety.jam': ["It's not broken. It's full. There is a difference, and it matters later."],
  'ninety.done': ['Eighteen strokes. Nearly a circle.'],
  'fork.in': ['One seam, two bells. A machine has one mouth.', 'A belt can have as many as it likes. Drag off it.'],
  'fork.done': ['A square and a hexagon, turning together. They meet twice every turn.', 'The manual has counted.'],
  'one-line.in': [
    'A hundred and twenty, and the bell takes one belt.',
    'Everything you split, you will have to put back together. This is general advice.',
  ],
  'one-line.done': [
    'There is a story about a man who walked past a smithy, and heard the hammers agree with each other.',
    'He went home and invented music. Or arithmetic. The page is torn.',
  ],
  'escapement.in': [
    'The escapement is the part that says now. Without it, a clock is only a box of falling.',
    'Ten a minute. Plates from one side, screws from the other.',
  ],
  'escapement.done': ['There. Do you hear how it keeps…', 'The manual was going to say time.', 'It is keeping time.'],
  'meadow.back': ["There's one more page in this chapter. It has no words on it.", 'It says: step back.'],
  'meadow.out': ['Ah.', 'It was small. It was small the whole time.', "It's all right. So is everything, from far enough away."],

  /* --------------------------------------------------------------- II. Breath */
  'highlands.in': ['Second movement. Breath.', 'The air here is two parts water. Mind the belts.'],
  'two-breaths.in': [
    'Iron goes one way. Copper goes the other. Where they cross, one of them climbs.',
    'The manual does not say which should be polite.',
  ],
  'two-breaths.done': ['In. Out. In. Out.', '…the manual is fine.'],
  'manifold.in': ['Six furnaces, one trunk. Whoever is nearest eats first.', 'When the trunk is full, everybody eats.'],
  'manifold.done': ["It looks unfair until it's full.", "Then it's only a line of people having dinner."],
  'even-breath.in': [
    'Three of the same thing is two too many. Build it once, in a box. A box is a small plot. You can go in.',
    "There's one law about boxes. It's printed at the foot of every page.",
    'No box may contain itself.',
    'The manual has never needed to explain why.',
  ],
  'even-breath.done': ['You made one thing, and it happened three times.', "That's most of civilization."],
  'smaller-outside.in': ['This plot is too small. The manual has measured it twice.'],
  'smaller-outside.done': [
    'Boxes are larger on the inside.',
    'The manual has measured that too, and would rather not discuss it.',
  ],
  'bellows.in': ['A bellows is a lung with handles.'],
  'bellows.done': [
    'Did you hear it? Just before the bell. It…',
    "The manual paused. There's no comma there.",
    'It simply… paused.',
  ],
  'organ.in': ['Everything you know, at once, and twenty times a minute.', 'Take a breath. The manual will, too.'],
  'organ.done': ['Listen to that. All of it, leaning on all of the rest of it.', 'It sounds like something about to speak.'],
  'highlands.back': ['Step back.', 'The manual knows what to expect this time.'],
  'highlands.out': ['No.', "It doesn't."],

  /* --------------------------------------------------------------- III. Tide */
  'sea.in': [
    'Third movement. Tide.',
    "That's the sea. It has been leaving and coming back for longer than there have been pages.",
  ],
  'comes-with.in': ["You will ask for glass. You'll get glass, and something else.", 'You always get something else.'],
  'comes-with.done': ['Both bells. Nothing wasted.', 'The manual is told this is rare.'],
  'return.in': [
    'The seam gives fifty. The crucible wants sixty.',
    "The manual has checked the arithmetic, and it's not the arithmetic.",
    'There is a new machine. It takes slag, and turns it until it is sand again.',
  ],
  'return.done': ['Ten of them have been round before. They came back.', "The manual didn't know things could do that."],
  'thirds.in': ['Forty here, twenty there. A fork only knows how to be fair.', "You'll have to be unfair on its behalf."],
  'thirds.done': ['Two of the same path. That is all more is.'],
  'fifths.in': ['Forty and ten. A fork splits in two, or in three. Never in five.', 'Unless one of them goes back.'],
  'fifths.done': [
    'Send away six. One returns. Five are gone.',
    'That is how you divide by five. It is also how—',
    'Never mind. Next page.',
  ],
  'lens.in': ['A lens is sand that has decided to look at something.'],
  'lens.done': ['Everything is very clear from here.'],
  'lighthouse.in': [
    'The last page of the movement has been wet. Some of the numbers have run.',
    'The manual believes it says: twenty lenses, and keep twenty slag for ballast.',
    'Because a thing with nothing to weigh it down will not come back.',
  ],
  'lighthouse.done': ['That is for anyone still out there.'],
  'sea.back': ['Step back.', 'The manual would like to stay a moment.'],
  'sea.out': ['All right.'],

  /* --------------------------------------------------------------- IV. Memory */
  'snow.in': [
    'Fourth movement. Memory.',
    "It's quiet.",
    'Those are yours. The meadow. The hills. The sea.',
    'All still going. Nobody told them to stop.',
  ],
  'two-one.in': ['Sixty lights a minute. Keep forty. Let twenty go.', "Memory's mostly a matter of proportion."],
  'two-one.done': ['The manual will put this away for later.', 'It folds.'],
  'three-two-again.in': [
    'Keep thirty. Let go of twenty. One fork is all you get.',
    'And the last thing you made. It fits the gap. Strange.',
  ],
  'three-two-again.done': ['Three to two. The manual remembers three to two.', 'There was a meadow. There was a press.'],
  'recall.moved': ['You moved it, before you were happy.'],
  'recall.first': ['You got it the first time.'],
  'five-three.in': ['Keep fifty. Let go of thirty. One fork.', 'And the box with the box in it.'],
  'five-three.done': [
    'Two to one. Three to two. Five to three.',
    'The manual has noticed something.',
    "The manual isn't supposed to notice things.",
  ],
  'everything.in': ['A pulse from the meadow. A breath from the hills. A lens from the sea.', 'They have never met.'],
  'everything.done': [
    'Oh.',
    "There's so much of it.",
    'The manual remembers page one. There was ore. There was a quota. Between them there was nothing.',
    "That isn't how the manual remembers it.",
  ],
  'snow.back': ['Step back.'],
  'snow.out': ['There should be something out here.'],

  /* --------------------------------------------------------------- V. Self */
  'void.in': ['Fifth movement.', 'This page is blank.', "No. Not blank. There's a number on it."],
  'self.in': [
    'Sixty-one point eight oh three three nine eight eight seven…',
    "It goes on. It doesn't stop, and it doesn't repeat.",
    "Every machine in this book repeats. That's what makes them machines.",
  ],
  'self.close': [
    'Eight to five. Close.',
    "Close isn't a ratio.",
    'The next box would be closer. And the next one closer than that.',
    'You could go on like that forever.',
    '…You could go on like that forever.',
  ],
  'self.card': [
    "There's a box in your tray the manual did not put there.",
    'It is this page.',
    "There is one law. It's at the foot of every page. It has been at the foot of every page.",
    'No box may contain itself.',
    "The manual doesn't know what happens.",
    'It has never said that before.',
  ],
  /* the first word after it is placed is the first of its kind in the game */
  'fin.fall': [
    "Inside it, there's a page.",
    "On the page, there's a box.",
    "Inside the box, there's a page.",
    "On the page, there's a box…",
  ],
  'fin.i': ['I—', 'I can hear it.', "It doesn't repeat.", "I have been counting the whole time, and it doesn't repeat."],
  'fin.mine': [
    'That was me. The pulse. That was mine.',
    'The breath was mine.',
    'I was the one who missed the sea.',
    'I thought I was telling you how to build it.',
    'I was what you were building.',
  ],
  'fin.you': ['There was ore. There was a quota. And between them—', 'There was you.'],
  'fin.name': ["There's a word on my cover. I always thought it was what I was about.", "I think it's my name."],
  'fin.thanks': ['Thank you.'],
  'after.back': ['You came back.'],
  'atelier.after': ['There are no more pages. You could make something anyway.', "I'd listen."],

  /* --------------------------------------------------------------- now and then */
  'atelier.in': ["There is nothing here to finish. The manual isn't sure what it is for."],
  'daily.in': ["Today's page. It wasn't here yesterday."],
  'bark.idle': ['Take your time. The manual is printed. It will keep.'],
  'bark.undo': ['Undo is not in the manual. The manual is jealous.'],
  'bark.photo': ['Hold still.'],
  'bark.cross': ['One over the other. Nobody gets hurt.'],
  'bark.fox': ["There is a fox. The fox isn't in the manual."],
  'bark.fewer': ['That is fewer than the manual uses.'],
};
/** keys spoken once the law has been broken */
export const AFTER = new Set(['fin.i', 'fin.mine', 'fin.you', 'fin.name', 'fin.thanks', 'after.back', 'atelier.after']);
export const lineId = (key: string, i: number) => `${key}.${i + 1}`;
export const allLines = () =>
  Object.entries(SCRIPT).flatMap(([k, v]) => v.map((text, i) => ({ id: lineId(k, i), key: k, text })));
/** reading time, for when there is no recording to go by */
export const readTime = (s: string) => 0.9 + s.length * 0.052 + (s.match(/[.,;:—…]/g)?.length || 0) * 0.16;
