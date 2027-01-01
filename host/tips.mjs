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
   text:'If the melody suddenly gets louder when your right hand takes over, play its first note more gently. A long note in the left hand fades as you hold it. For a smooth change, match the volume you hear at the end of that note.',
   more:'A change of hands can also leave a tiny silence in the middle of a tune. Without pedal, that happens when you lift the left finger before the right hand plays.\n\nFor a smooth handover, release the left key just as the right note sounds. If you still hear a little jolt but there’s no gap, the timing may already be right. That’s when a softer first note in the right hand helps.',
   sources:[{title:'Graham Fitch · Zigzag Practice',url:'https://practisingthepiano.com/zigzag-practice/'},{title:'Graham Fitch · Mind the Gap!',url:'https://practisingthepiano.com/mind-the-gap/'}]
 },
 'Holding a key without continuing to push':{
   text:'You can let go of the effort of playing a note long before you let go of the key. The moment to notice is when another finger gets ready to play. If the finger holding the note pushes harder just then, ease back to the light pressure that keeps the key down.',
   more:'On an acoustic piano the hammer has already bounced off the strings. Keeping the key down lets them ring. Pushing harder can make the hand work against itself without changing the sound at all.\n\nA gentle curve in the other fingers is normal. If a fingertip pulls in towards your palm and stays there, it has to travel back out before it can play. You might have plenty of time for that at a slow pace. It can get in the way as the tune speeds up. Curling alone can’t tell you how hard you’re pressing.',
   sources:[{title:'Randall Faber · Articulation and the Wrist',url:'https://pianoadventures.com/blog/2016/02/01/level-1-articulation-and-the-wrist/'},keyBed,{title:'Therese Milanovic · Curving and curling',url:'https://www.theresemilanovic.com/faq-my-student-wont-curl-their-fingers-what-should-i-do/'},{title:'Yamaha · How Does a Piano Work?',url:'https://hub.yamaha.com/pianos/p-acoustic/how-does-a-piano-work/'}]
 },
 'Arriving on the next keys before playing them':{
   text:'If you hear an extra note after a jump to a chord, one finger may be hitting two keys. During the rest before the chord, touch the keys lightly. If you feel the gap between two white keys under a fingertip, slide it to the centre of the key you want before pressing down.',
   more:'When a chord comes out wrong, which notes you missed can tell you what to move. Suppose all three notes came out one key to the right. The spacing between your fingers was fine. The whole hand landed too far to the right.\n\nNow suppose the bottom two notes were right and only the top one was too high. Keep the two fingers that landed correctly in place and bring the top finger closer to them. Moving the whole hand would throw off the two notes you already had right.',
   sources:[{title:'Graham Fitch · Precision Measurement in Jumps',url:'https://practisingthepiano.com/precision-measurement-in-jumps/'}]
 },
 'Reading repeated chords as one shape and a rhythm':{
   text:'When several chords look alike, read the first one in full. Then look for what changes. If only the top note moves, you can leave the other two fingers over the same keys.',
   more:'Four copies of a three-note chord give you twelve notes to read one at a time. Once you recognise the pattern, you can remember it as “same chord four times”.\n\nThat leaves room to notice the rhythm. The keys might stay the same while the last chord lasts twice as long. The position of each note tells you which key to play. Its shape and any dot to its right tell you how long it lasts.',
   sources:[chunks,durations]
 },
 'Finding middle C when the melody crosses between staves':{
   text:'A big jump on the page can be just one white key on the piano. From B just above the lower set of lines to middle C just below the upper set, move one key to the right.',
   more:'The short line through middle C can be drawn in two places. It can sit just above the five bass lines or just below the five treble lines. Both versions mean the same key.\n\nThe B below middle C and the D above it are its immediate neighbours. Knowing where middle C sits on both halves of the page lets you read those steps straight across the gap.',
   sources:[middleC,{title:'Hoffman Academy · Guide notes on the grand staff',url:'https://www.hoffmanacademy.com/blog/staff-in-music'}]
 },
 'Making a quiet note speak reliably':{
   text:'To play more quietly, press the key more slowly and still take it all the way down. If you try to play softly by stopping halfway, some notes may disappear altogether.',
   more:'On an acoustic piano, the speed of the key sends the hammer towards the strings faster or slower. A slower hammer makes a softer sound. If the key barely moves, the hammer may never reach the strings.\n\nThat’s why playing quietly can feel surprisingly deliberate. The finger still follows the key to the bottom. Once it gets there, there’s no need to keep pushing.',
   sources:[keyBed]
 },
 'Dotted notes and early entrances':{
   text:'In 4/4, a dotted half note followed by a quarter note divides the bar into three beats and one. The short note starts on beat four. Starting it on three makes the two notes sound equally long.',
   more:'A half note lasts two beats. The dot adds half of that length, one more beat. So the first note lasts through beats one, two and three. A quarter note on four fills the rest of the bar.\n\nAn early second note can be hard to spot if you hold it until the next bar. You still arrive at the next bar on time, but the second note has lasted twice as long as written.',
   sources:[durations,meter]
 },
 'Keeping time as a long note fades':{
   text:'A fading piano note can fool you into starting the next note early. If the tune has been moving one note per beat, a three-beat note lasts as long as the previous three notes put together, even if you can barely hear it by the end.',
   more:'A soft piano note may be hard to hear well before its three beats are up. A louder one may still be ringing when the next note is due. Waiting for the sound to die away would give those two notes different lengths.\n\nA violinist can feel time passing in the movement of the bow. A pianist’s finger can be still almost immediately. The steady rhythm you just heard gives you a way to judge that same stretch of time.',
   sources:[{title:'Graham Fitch · A Ghost Story',url:'https://practisingthepiano.com/a-ghost-story/'}]
 },
 'The release of the final note':{
   text:'For a four-beat ending in 4/4, let go where the next bar would start. If you lift your finger as beat four arrives, you’ve cut the note short by a whole beat.',
   more:'Beat four is the start of the last beat. From one to two is one beat, two to three makes two, and three to four makes three. The time from four to the next one completes the note.\n\nIn the middle of a piece, the next note often tells you exactly when to release the old one. At the end, that next note is missing. Its place in time is still a useful guide for when to lift.',
   sources:[durations,meter]
 },
 'Chords and single notes at one tempo':{
   text:'When one chord per beat changes to one note per beat, keep the same gap between sounds. If four single notes take as long as two chords did, you’ve doubled the speed.',
   more:'The first single note can land exactly on time. The giveaway is how soon the second one follows. If it arrives after half the usual gap, the change of speed has already happened.\n\nOnce the faster notes settle into an even rhythm, they can sound quite steady on their own. The last two chords give you a better comparison. Their spacing tells you how far apart the first two single notes should be.',
   sources:[meter,{title:'Hoffman Academy · Blocked and broken chords',url:'https://www.hoffmanacademy.com/blog/read-chord-symbols-piano'}]
 },
 'Accents inside a loud passage':{
   text:'If four chords each have a > above them, give each chord its own emphasis. The first can sound especially strong simply because it follows a quiet passage. The middle two are easier to overlook.',
   more:'The letter f means forte, or loud. It sets the general volume of the passage. The > is an accent and applies to the particular chord it sits above.\n\nYou can make a very clear change from soft to loud and still let the middle chords fade back to their ordinary volume. Each accent should come through, even if the four chords vary a little in strength.',
   sources:[{title:'Hoffman Academy · Accent and forte',url:'https://www.hoffmanacademy.com/blog/music-terms-for-beginning-piano-students'},dynamics]
 },
 'A softer repeat with the same rhythm':{
   text:'To make a repeated tune sound like an echo, play it more quietly and keep the notes just as far apart in time. Slowing down as well can make it sound as if the piece is ending.',
   more:'The letter p stands for piano, Italian for soft. It tells you how loudly to play. The note lengths and the pace you’ve already established still apply.\n\nWhen the louder tune comes straight back, keeping that same pace through the quiet passage lets it return exactly when the listener expects it. Slowing down can be expressive too, especially if the music is actually coming to a close.',
   sources:[dynamics]
 },
 'Recognising notes versus remembering movements':{
   text:'A useful sign that your reading is improving is spotting a familiar pattern in a piece you’ve never played. An old piece can get faster simply because your fingers remember what comes next, even while you’re looking at the page.',
   more:'Suppose you know a tune that starts with three strikes of the same key followed by a step up. On a new page, you spot three notes at the same height and the fourth in the space just above them.\n\nEven if this tune starts on a different key, you already know how the first four notes move. That’s a piece of reading skill you can use again and again.',
   sources:[{title:'Graham Fitch · Developing Sight Reading Skills',url:'https://practisingthepiano.com/developing-sight-reading-skills/'},chunks]
 },
 'Finger numbers and hand position':{
   text:'A small 1 above a note means “use your thumb”. To find the key, look at where the note sits on the lines. The same thumb can play C in one piece and D in the next.',
   more:'Many early pieces put the right thumb on middle C. That makes it easy to read a 1 as a shortcut for C, right up until the music asks the hand to move.\n\nIf the hand shifts one white key to the right, the thumb is now on D. The number still means the same finger. The note has moved on the page because the pitch changed.',
   sources:[middleC]
 },
 'Reading steps and repeats':{
   text:'In a tune that uses only white keys, two notes on neighbouring lines of the staff are a skip apart. The space between those lines stands for the white key you skip.',
   more:'For example, if the first line stands for E, the space just above it is F and the next line up is G. Moving from the E line to the G line takes you past F.\n\nThis also works going down. Once you know the starting key, you can see whether to stay there, move to its neighbour or skip over one key without naming every note first.',
   sources:[steps,{title:'Hoffman Academy · Sight Reading, Skips',url:'https://www.hoffmanacademy.com/lessons/piano/video/sight-reading-skips'}]
 },
 'Looking ahead while reading':{
   text:'If you hesitate after a string of repeated notes, look at the first different note while you’re still playing the repeats. Once you know how many repeats are left, you can use that time to find where you’re going.',
   more:'Suppose the same chord appears four times, then the tune moves to a single note. By the third chord, your hand already knows how to play the fourth. Your eyes can be finding the single note and which hand plays it.\n\nThat’s why “look one bar ahead” can be awkward advice. You might take in a whole bar of repeats at a glance, while one unfamiliar chord takes just as much attention.',
   sources:[{title:'Foundations of Aural Skills · Eye Movements',url:'https://uen.pressbooks.pub/auralskills/chapter/eye-movements/'},chunks]
 },
 'Short sounds versus faster notes':{
   text:'To make a note sound short without speeding up, lift your finger earlier and let the next note start on its usual beat. The silence between them still takes up time.',
   more:'Suppose two notes start one beat apart. Without pedal, holding the first key until the second one sounds connects them. Lifting halfway through the beat leaves half a beat of silence.\n\nIn both versions the second note starts in exactly the same place. If it starts as soon as you lift halfway through, the gap between the two starts has shrunk to half a beat. That’s when the rhythm changes.',
   sources:[touch]
 },
 'The two meanings of a dot':{
   text:'A dot to the right of a note adds half its length. Two beats become three. A dot above or below a note means to lift your finger early and still start the next note on time.',
   more:'In 4/4, a quarter note lasts one beat. A dot to its right adds half that length, so the next note starts a beat and a half later.\n\nA dot above or below is called staccato. The same quarter note still takes up one beat. You lift the finger early and the rest of that beat is silent.',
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
