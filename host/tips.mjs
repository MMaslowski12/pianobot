// Both parts of a tip are available without a model call or web access.
// Topic names are also used for saved selections and dismissals.
const durations={title:'Open Music Theory · Notating Rhythm',url:'https://viva.pressbooks.pub/openmusictheory/chapter/notating-rhythm/'}
const meter={title:'Open Music Theory · Simple Meter and Time Signatures',url:'https://viva.pressbooks.pub/openmusictheory/chapter/simple-meter-and-time-signatures/'}
const touch={title:'Hoffman Academy · Piano Sound and Touch',url:'https://www.hoffmanacademy.com/blog/piano-sound'}
const dynamics={title:'Hoffman Academy · Dynamics',url:'https://www.hoffmanacademy.com/blog/all-about-dynamics'}
const steps={title:'Hoffman Academy · Sight Reading, Steps & Repeats',url:'https://www.hoffmanacademy.com/lessons/piano/video/sight-reading-steps-repeats'}
const chunks={title:'Foundations of Aural Skills · Sight Reading in Chunks',url:'https://uen.pressbooks.pub/auralskills/chapter/sight-reading-in-chunks/'}
const middleC={title:'Hoffman Academy · Middle C',url:'https://www.hoffmanacademy.com/blog/middle-c-piano'}
const keyBed={title:'Graham Fitch · A Matter of Pressing Concern',url:'https://practisingthepiano.com/keybedding-tension/'}

export const tips={
 'Passing a melody between hands without a bump':{
   text:'A melody can change hands without the listener noticing. The trick is to match both the timing of the handover and the strength of the sound. Either one can give the switch away.',
   more:'Suppose the left hand holds a long note and the right hand takes the next one. For a smooth connection without pedal, the left key comes up just as the right one sounds. A little silence between them can make the tune seem to stop for breath.\n\nNow suppose the timing is perfect. The long note has been fading. If the right hand comes in as loudly as the left hand started, that fresh sound can jump out. A gentler entrance can make it sound like the same person is still singing the line. That depends on whether the music calls for a continuation or a new beginning.',
   sources:[{title:'Graham Fitch · Zigzag Practice',url:'https://practisingthepiano.com/zigzag-practice/'},{title:'Graham Fitch · Mind the Gap!',url:'https://practisingthepiano.com/mind-the-gap/'}]
 },
 'Holding a key without continuing to push':{
   text:'A loud note can be held with very little effort. Once it sounds, the useful part of the push is over. Pressing harder for the remaining three beats can’t keep the sound from fading.',
   more:'On an acoustic piano, a key near the middle has two jobs. At the start it sends a hammer towards the strings. The hammer bounces off almost immediately. Keeping the key down holds a small felt pad, the damper, away so the strings can keep vibrating.\n\nWithout pedal, the useful amount of pressure during the hold is just enough to keep the key down. The sound can keep ringing while the rest of the hand prepares what comes next.',
   sources:[keyBed,{title:'Yamaha · How Does a Piano Work?',url:'https://hub.yamaha.com/pianos/p-acoustic/how-does-a-piano-work/'}]
 },
 'Arriving on the next keys before playing them':{
   text:'The hand can arrive early while the chord stays exactly on time. When a hand has a rest before it changes position, its fingertips can already be touching the next keys in silence.',
   more:'If the sideways trip and the downward press happen in one motion, the first evidence that a finger landed between keys may be a wrong note. Arriving on the surface first gives the hand time to feel where it landed.\n\nThere are two different distances to get right. The whole hand can travel too far, or the hand can be in the right place with one finger spread too wide. This distinction is especially useful when just one note in a chord keeps going astray. It applies when the hand is free to move without cutting the previous sound short.',
   sources:[{title:'Graham Fitch · Precision Measurement in Jumps',url:'https://practisingthepiano.com/precision-measurement-in-jumps/'}]
 },
 'Reading repeated chords as one shape and a rhythm':{
   text:'Four identical three-note chords put twelve noteheads on the page. A pianist can read that as one hand shape played four times. The useful question is where the shape first changes.',
   more:'If the bottom two notes stay put and only the top one moves, most of the hand already knows where to go. Seeing what stays the same leaves more attention for the one moving note.\n\nThe rhythm is a separate pattern. Four appearances of the same chord could be evenly spaced, or the first could last much longer than the others. A familiar shape tells you which keys to use. The stems, dots and rests tell you when.',
   sources:[chunks,durations]
 },
 'Finding middle C when the melody crosses between staves':{
   text:'The two printed positions for middle C lead to the very same piano key. The short line just above the bass staff and the short line just below the treble staff both stand for middle C.',
   more:'The large blank space between the two sets of lines makes a hand change look like a jump. There’s a useful way to read straight through it. The white key immediately below middle C is B, written in the space just above the bass staff. The white key just above middle C is D, in the space just under the treble staff.\n\nSo the music can move from the lower staff to the upper one in a single step. The printed gap leaves room for markings. It doesn’t measure how far the hand travels.',
   sources:[middleC,{title:'Hoffman Academy · Guide notes on the grand staff',url:'https://www.hoffmanacademy.com/blog/staff-in-music'}]
 },
 'Making a quiet note speak reliably':{
   text:'A quiet note can use the full depth of the key. The difference is how fast the key goes down. Trying to stop halfway makes it easy for a soft note to disappear altogether.',
   more:'On an acoustic piano the hammer has to travel far enough to reach the string. A slower, complete stroke can send it there gently. A shallow stroke can stop before the mechanism releases the hammer.\n\nThis matters when a phrase repeats quietly. If a note sometimes vanishes in the repeat, the first thing to distinguish is whether the key went down more slowly or simply travelled less far. They can feel similar under the finger and sound completely different.',
   sources:[keyBed]
 },
 'Dotted notes and early entrances':{
   text:'The next bar can start exactly on time even when the rhythm inside this one is wrong. An early entrance gives the second note some of the first note’s time.',
   more:'In 4/4, a half note gets two beats. The dot adds half of those two, giving it three. The final quarter note starts on beat four and has one beat left.\n\nIf that last note starts on beat three instead, the bar divides into two equal halves. It can sound very tidy. What disappears is the contrast between a long sound and a short step into the next bar.',
   sources:[durations,meter]
 },
 'Keeping time as a long note fades':{
   text:'A piano note fades at its own speed. That makes the sound dying away a poor clock for the next note. A pianist can keep the rhythm of the preceding short notes going silently inside the long one.',
   more:'A violinist still has a bow travelling while a note lasts. At the piano the fingers can be finished moving almost as soon as the sound starts. That’s an easy place to lose the sense of movement.\n\nIf a phrase has been moving in steady quarter notes, a three-beat note still occupies three of those same spaces. Only the first has a new sound. The other two can have exactly the same sense of forward movement, even as the piano gets quieter.',
   sources:[{title:'Graham Fitch · A Ghost Story',url:'https://practisingthepiano.com/a-ghost-story/'}]
 },
 'The release of the final note':{
   text:'Beat four is the beginning of the last beat. Letting go of a four-beat final note as four arrives gives it only three beats.',
   more:'The easiest landmark for the release is where the next bar would have started. From one to two is one beat, two to three is another, and three to four makes three. The stretch from four to the next one completes the note.\n\nIn the middle of a piece another note usually marks that boundary for you. At the end, without pedal, the release itself has that job. That’s why a perfectly steady ending can still feel cut short.',
   sources:[durations,meter]
 },
 'Chords and single notes at one tempo':{
   text:'A good way to hear a sudden change of speed is to compare whole groups. If four single notes fit into the time the previous two chords occupied, the pace doubled, even if every note sounded evenly spaced.',
   more:'This comparison works when each chord and each single note is written as a quarter note. The stacked notes of a chord all start together. Three fingers move, but the listener hears one event.\n\nThe first single note can be exactly on time. It’s the distance from that note to the second one that reveals whether the old beat carried across the change.',
   sources:[meter,{title:'Hoffman Academy · Blocked and broken chords',url:'https://www.hoffmanacademy.com/blog/read-chord-symbols-piano'}]
 },
 'Accents inside a loud passage':{
   text:'A single strong chord after a quiet phrase can make the whole return seem loud. It’s possible to hear that contrast clearly and still miss the individual accents that follow.',
   more:'The letter f means forte, or loud, and describes the general level of the passage. A small > over a chord gives that particular sound extra emphasis.\n\nIf all four chords have a >, the middle two each need some presence of their own. There’s still room to shape the group. The markings don’t demand four identical blows.',
   sources:[{title:'Hoffman Academy · Accent and forte',url:'https://www.hoffmanacademy.com/blog/music-terms-for-beginning-piano-students'},dynamics]
 },
 'A softer repeat with the same rhythm':{
   text:'A phrase can sound farther away on its second appearance without getting any slower. Keeping the original spacing between notes makes a quiet repeat sound like an echo.',
   more:'The marking p means piano, or soft. If the repeat also stretches out in time, the listener may hear the music winding down towards an ending. That can be a lovely effect when the phrase is coming to rest.\n\nWhen the music goes straight back to the opening, keeping the beat moving through the quiet part makes the return feel like it belongs to the same thought. The p by itself leaves the tempo alone.',
   sources:[dynamics]
 },
 'Recognising notes versus remembering movements':{
   text:'An old piece can feel easy to read because one movement reminds the fingers what comes next. Even with eyes on the page, memory can be doing most of the work.',
   more:'A clue is the size of the gap between a familiar line and a new line with similar rhythms and hand movements. A familiar line may flow almost by itself while the new one requires a decision at every note.\n\nMemory is useful. One way reading starts to catch up is when a familiar pattern becomes recognisable in a different piece, even starting on a different key. The pattern can now help you on the first encounter.',
   sources:[{title:'Graham Fitch · Developing Sight Reading Skills',url:'https://practisingthepiano.com/developing-sight-reading-skills/'},chunks]
 },
 'Finger numbers and hand position':{
   text:'A small 1 above a right-hand note means the thumb. When several early pieces put the thumb on middle C, it’s easy to start reading that 1 as C. The shortcut works until the hand moves.',
   more:'If the right hand moves one white key to the right, the thumb can now be on D while all the finger numbers stay the same. Another passage might use the second finger for middle C.\n\nThe printed note’s position gives the pitch. The number suggests a way to reach it that leaves the other fingers well placed for what comes next.',
   sources:[middleC]
 },
 'Reading steps and repeats':{
   text:'On a page of white-key music, a note moving from a line to the space immediately above it means one white key up. A note moving from one line to the next line up skips a white key.',
   more:'The space between those two lines is a note position of its own. That’s the easily missed detail. Two neighbouring lines look adjacent, but there’s a whole white key between the notes they represent.\n\nAfter finding a starting note, a reader can recognise repeats, steps and skips by their shapes. Each new note then carries information about how to get there even before you name it.',
   sources:[steps,{title:'Hoffman Academy · Sight Reading, Skips',url:'https://www.hoffmanacademy.com/lessons/piano/video/sight-reading-skips'}]
 },
 'Looking ahead while reading':{
   text:'A run of repeated notes gives the eyes a head start. Once the number and rhythm of the repeats are clear, the eyes are free to find the first note that changes while the fingers finish the group.',
   more:'Looking ahead means keeping a small amount of music in memory while reading the next bit. A comfortable amount might be several repeated notes, but only one unfamiliar chord. There’s no single distance the eyes have to stay ahead.\n\nA hesitation at the end of a long note can have two different causes. The hand may need time to move, or the player may only just have discovered where it needs to go. Learning the difference matters because a faster hand only solves the first problem.',
   sources:[{title:'Foundations of Aural Skills · Eye Movements',url:'https://uen.pressbooks.pub/auralskills/chapter/eye-movements/'},chunks]
 },
 'Short sounds versus faster notes':{
   text:'The space between two notes can change without moving either note off the beat. Without pedal, lifting the first key earlier turns part of its time into silence.',
   more:'There are two separate moments here. One is when the old sound ends. The other is when the new sound starts. If the next note starts on time, an earlier release can make the music sound lighter or more detached.\n\nIf the next note moves earlier as well, the rhythm has changed. That’s why a recording can sound unexpectedly hurried even though all the fingers are making very clear, short sounds.',
   sources:[touch]
 },
 'The two meanings of a dot':{
   text:'A tiny dot can make a note longer or shorter. Its position gives it away. A dot to the right adds time. A dot directly above or below asks for a short, separated sound.',
   more:'In 4/4 a quarter note with a dot on its right lasts a beat and a half. The next note starts half a beat later than it otherwise would.\n\nA dot above or below is called staccato. That same quarter note still occupies one beat. The key comes up early and silence fills the rest of the beat before the next note starts.',
   sources:[durations,{title:'Hoffman Academy · Staccato dots in Lesson 74',url:'https://www.hoffmanacademy.com/lessons/piano/video/debka-hora'}]
 }
}

export function randomTip(topics,messages,available=Object.keys(tips)){
 if(!available.length)return
 const selected=available.filter(topic=>topics?.includes(topic))
 const pool=selected.length?selected:available
 const seen=new Set(messages.map(m=>m.tip))
 const fresh=pool.filter(topic=>!seen.has(topic))
 const choices=fresh.length?fresh:pool
 const tip=choices[Math.floor(Math.random()*choices.length)]
 return {tip,...tips[tip]}
}
