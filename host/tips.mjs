// The teacher selects topics during a review. The explanations and examples
// are written here so displaying a tip needs no model call or web access.
const durations={title:'Open Music Theory · Notating Rhythm',url:'https://viva.pressbooks.pub/openmusictheory/chapter/notating-rhythm/'}
const meter={title:'Open Music Theory · Simple Meter and Time Signatures',url:'https://viva.pressbooks.pub/openmusictheory/chapter/simple-meter-and-time-signatures/'}
const touch={title:'Hoffman Academy · Piano Sound and Touch',url:'https://www.hoffmanacademy.com/blog/piano-sound'}
const dynamics={title:'Hoffman Academy · Dynamics',url:'https://www.hoffmanacademy.com/blog/all-about-dynamics'}
const steps={title:'Hoffman Academy · Sight Reading, Steps & Repeats',url:'https://www.hoffmanacademy.com/lessons/piano/video/sight-reading-steps-repeats'}

export const tips={
 'Dotted notes and early entrances':{
   text:'A bar can end exactly on time and still have the wrong rhythm inside it. In 4/4, a dotted half note takes three beats. The dot adds half the original two beats. That leaves one beat for the final quarter note.\n\nIf the last note comes in a beat early, the two notes divide the bar evenly. The next bar can still start perfectly. What disappears is the contrast between a long sound and a short step into the next bar.',
   sources:[durations]
 },
 'Keeping time as a long note fades':{
   text:'A piano note is loudest near the start and fades even while the key stays down. That makes the end of a long note a surprisingly poor guide to when the next one belongs.\n\nGraham Fitch points out that a pianist can stop moving almost immediately after making a sound. A violinist still has the bow moving. At the piano the beat has to continue through those quieter moments, even when there’s nothing new for the fingers to do.',
   sources:[{title:'Graham Fitch · A Ghost Story',url:'https://practisingthepiano.com/a-ghost-story/'}]
 },
 'The release of the final note':{
   text:'A four-beat final note has a particularly easy place to lose a beat. Beat four is the beginning of its last beat. Releasing the key as four arrives gives the note only three beats.\n\nWithout pedal, the release that completes all four comes where the next bar would start. In the middle of a piece another note usually makes that boundary obvious. At the end, the release itself marks it.',
   sources:[durations,meter]
 },
 'Chords and single notes at one tempo':{
   text:'Four quarter-note chords and four single quarter notes take the same amount of time. Each chord might involve three keys, but the three sounds start together. They occupy one place in the rhythm.\n\nThat’s why a melody can sound even on its own and still rush. If four single notes fit into the time the previous two chords occupied, the pace has doubled at the handover.',
   sources:[meter,{title:'Hoffman Academy · Blocked and broken chords',url:'https://www.hoffmanacademy.com/blog/read-chord-symbols-piano'}]
 },
 'Accents inside a loud passage':{
   text:'The f at the start of a passage means forte, or loud. A small > over an individual chord asks for emphasis on that particular attack. Those markings tell you different things.\n\nAfter a quiet phrase, one strong chord can make the entire return seem loud. If the middle chords fade into the background, the change to forte may be clear while some of the written accents disappear. There’s room to shape the group without making every chord identical.',
   sources:[{title:'Hoffman Academy · Accent and forte',url:'https://www.hoffmanacademy.com/blog/music-terms-for-beginning-piano-students'},dynamics]
 },
 'A softer repeat with the same rhythm':{
   text:'A repeated phrase marked p, for piano or soft, can sound like an echo of the first one. The change is in the strength of the sound. The written lengths of the notes still apply.\n\nIf the repeat also slows down, it can sound as though the phrase is ending. That can be an expressive choice, but the p alone gives no instruction to slow down.',
   sources:[dynamics]
 },
 'Recognising notes versus remembering movements':{
   text:'A familiar piece can get easier much faster than reading does. After a few repetitions, the movement of one finger starts reminding you what comes next. You can be looking at the page while memory does most of the work.\n\nOne clue is a big gap between how easily a familiar line flows and how much effort a new line of similar difficulty takes. Memory is useful. It just makes the familiar piece a poor measure of how easily you can read a new one.',
   sources:[{title:'Graham Fitch · Developing Sight Reading Skills',url:'https://practisingthepiano.com/developing-sight-reading-skills/'}]
 },
 'Finger numbers and hand position':{
   text:'A small 1 above a right-hand note means the thumb. When several early pieces put the thumb on middle C, it’s easy to start reading that 1 as C. The shortcut works until the hand moves.\n\nA different piece can put the thumb on another key and use a different finger for middle C. The note’s position on the staff tells you the pitch. The number tells you which finger the editor suggests for reaching it.',
   sources:[{title:'Hoffman Academy · Which finger goes on middle C?',url:'https://www.hoffmanacademy.com/blog/middle-c-piano'}]
 },
 'Reading steps and repeats':{
   text:'Once the starting note is clear, the next written note already tells you something before you’ve named it. In a simple white-key passage, moving from a line to the neighbouring space above means the next white key up. Staying at exactly the same height means the pitch repeats.\n\nThis is why someone can read a little tune fluently without silently naming every letter. They recognise the movement between the notes as well as the individual notes.',
   sources:[steps]
 },
 'Looking ahead while reading':{
   text:'In fluent reading, the eyes can already be taking in the next small group of notes while the hands finish the current one. There’s a little overlap between reading and playing.\n\nThat helps explain a hesitation after a long note. There may have been plenty of time to move the hand, yet the next note still came as a surprise. Looking ahead takes working memory, so the amount a player can comfortably see ahead varies with the difficulty of the music.',
   sources:[{title:'Foundations of Aural Skills · Eye Movements',url:'https://uen.pressbooks.pub/auralskills/chapter/eye-movements/'}]
 },
 'Short sounds versus faster notes':{
   text:'Two notes can start exactly one beat apart and sound quite different depending on when the first key comes up. Without pedal, an early release leaves a gap. A release just as the next key goes down connects the sounds.\n\nA short, detached note can be intentional. Its remaining time becomes silence. If the next note also starts early, the rhythm has changed as well as the touch.',
   sources:[touch]
 },
 'The two meanings of a dot':{
   text:'A dot immediately to the right of a note adds half its value. A dot directly above or below the note is a staccato mark, which calls for a short, separated sound. The position of that tiny dot changes the instruction completely.\n\nFor a quarter note in 4/4, a dot on the right gives it a beat and a half. A staccato dot above it still leaves one beat before the next quarter note, with silence filling part of that beat.',
   sources:[durations,{title:'Hoffman Academy · Staccato dots in Lesson 74',url:'https://www.hoffmanacademy.com/lessons/piano/video/debka-hora'}]
 }
}

export function randomTip(topics,messages){
 const selected=Object.keys(tips).filter(topic=>topics?.includes(topic))
 const pool=selected.length?selected:Object.keys(tips)
 const seen=new Set(messages.map(m=>m.tip))
 const fresh=pool.filter(topic=>!seen.has(topic))
 const choices=fresh.length?fresh:pool
 const tip=choices[Math.floor(Math.random()*choices.length)]
 return {tip,...tips[tip]}
}
