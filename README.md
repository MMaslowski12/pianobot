# Piano

Piano is a macOS piano teacher for a MIDI keyboard. Record a take, compare it with your score, hear a correction and practise it with live MIDI feedback. The teacher can also change the app itself when you ask.

## Build and run

Use an Apple Silicon Mac running macOS 14 or later with Command Line Tools, Node at `/opt/homebrew/bin/node`, FFmpeg with libx264, FFprobe and the Codex CLI. The development versions were Node 22.23.5, FFmpeg 9.0.2 and Codex CLI 0.177.3. No npm install is required.

```sh
./build.sh
open ~/Applications/Piano.app
```

The first build downloads the Salamander piano samples, verifies the archive and creates a locally signed app. Passing an explicit destination to `./build.sh` builds a separate copy. Each copy uses the same local lesson data.

Sign in with ChatGPT for the teacher. Model availability depends on your account. The integrated score review and exercise designer use Astra with Ultra reasoning available. Existing exercises and recording work offline. Speech is optional and uses ElevenLabs credits.

## Practise

Open `~/Applications/Piano.app`. Connect the USB piano with a data cable. Look for its name and press one key to see the keyboard light up. Position the camera above or diagonally across both hands and wrists.

The camera starts off each time you open Piano. Use **Enable camera & preview** to turn it on before starting, or use the **Camera** switch during a lesson. Switch **Mic** on to see its input level in preview or during a lesson. With only the mic selected, choose **Preview mic**. **Stop preview** releases the inputs without changing your lesson selections. Preview stays on this Mac and saves no take. During a lesson a live thumbnail remains available when looking at the book or a replay.

1. Click **Start lesson** to begin without recording. Use **Show book** to photograph, paste, or import a page, then crop it and press **Use page**. Or ask the teacher for the full notes. The score opens in **Exercise**. Switch between **Book**, **Camera**, and **Exercise** below the main view.
   On **Exercise**, start playing the highlighted notes. Piano listens over MIDI, uses your opening rhythm to set the tempo, and checks the written pitches, chords, timing and longer holds. Each note shows the measured gap to the preceding onset, the target and the signed difference in milliseconds. Negative means early. The first error appears under the staff. Play the opening again to retry. Ask the teacher to isolate bars, reopen a previous exercise, change the tolerance, or check the last result. This works without recording a take.
2. Click **Start take**, play, and click **End take**. Questions sent while recording wait until you finish, then go to the teacher in order. After 30 minutes without a piano or app interaction, Piano ends the take and session at your last interaction and discards the idle tail.
3. Read the lesson and chat replies as they appear. When **Lesson ready** fades in, choose **Hear it out** to start or **Back** to keep practicing. The lesson stays in Teacher. Use **Hear feedback** to hear it later or **Replay lesson** to repeat it. Turn on **Voice** for Niko. **Stop sound** or Escape stops playback.
4. Play again with **Start take**. You can ask for a focused exercise at any time. **Back to exercise** leaves a detour. **End lesson** asks for confirmation, saves any open take and prepares your summary. **Start lesson** then opens a fresh conversation. When Piano reopens, lessons from previous days stay in **History**.

After you accept the initial disclosure, Piano saves free-play MIDI locally outside takes, including before Start lesson and while paused. Ending a lesson stops that session's capture. On each teacher request it sends the new events since the previous delivery. A fresh teacher conversation receives the full free-play history of that lesson. Free play never starts a recording or a review. Adjust **Metronome** below Teacher with − and + or type a BPM. A tempo from the teacher sets this same control while stopped.

After a MIDI take, Astra Medium explains what happened, where it happened and how much it matters. If the score needs more work, Ultra continues in the background. Open **Review** to see the passage discussed in the lesson. Select the take itself for the full recording. Click a marked note to read the comparison and hear **Mine** or **Score**. **Target** in a chat comparison plays the teacher’s edited example. Earlier reviews stay with their takes.

For an obvious slip, the teacher gives a short correction. **More on this** asks about that exact take. **General tips** and **Random tips** show a teaching idea selected for your level. **Learn more** expands the explanation in place, even offline. **Dismiss** removes the tip from the conversation and future suggestions on this Mac. The teacher can still point out mistakes in your playing. Until your first score review, Piano draws from the full beginner collection.

Your selected model handles chat and passes new exercise requests to Astra Ultra. For an exercise you request directly in chat, Ultra writes a proposal first. Read the proposal in Teacher and choose **Build with Ultra** to approve it. Ultra builds in the background. The area above the chat box shows each active task, its elapsed time and a separate Cancel button. You can keep asking questions during a review or app edit. Each answer appears under its question. Typing a follow-up leaves spoken feedback playing. A deliberate model choice in **Re-run exercise** still applies to that rerun.

The teacher can inspect the installed sources to explain a bug. When you ask for a software change, even “fix that” after a diagnosis, it can change the grader, interface and actions. The model decides when a message requests an edit. Piano runs the build script from the edited copy and replaces that installation without a second approval. The interface and lesson service reload when idle. Native changes apply on the next launch. Edits persist independently of lesson history and stay outside your Git checkout.

For headphones, plug them into the Mac and select **Settings → Piano sound**. Leave **Voice output** on the system default to hear both the live keys and teacher there. Turn down your piano’s speakers while keeping USB MIDI connected. **Piano volume** controls the instrument. The switch starts off and is remembered.

The header selects the model and reasoning effort for subsequent turns. Changing model starts a fresh model thread with the local profile and relevant evidence. Click the usage percentage for reported windows and session details.

## Teacher and student

Open **Settings → Teacher & memory** to edit or clear your student profile. It starts blank. The teacher uses the profile, recent observations and previous recap, and asks when missing information affects the lesson. It can update the profile as you learn. Edit the teaching style there or request a change in a typed message.

[The full AI instructions](host/PROMPTS.md) are part of the app. Piano selects the relevant sections for each task. Personal teaching instructions override the default style. Existing profiles and teaching instructions survive app updates.

## Voice and privacy

Voice defaults off on a new installation. The default voice is Niko via ElevenLabs Flash. The signed-in Codex plugin generates speech, or an ElevenLabs API key can be entered in a native Keychain dialog. Starting a spoken lesson or answer sends its speech text and voice settings for generation, which costs credits. Replay uses cached lines for the chosen voice and model. Stopping playback cannot recall an already submitted line. There is no macOS speech fallback. Hold the microphone button in chat to send the recorded question directly to an audio-capable teacher model on release. The separate Mic switch controls take audio.

For early playback, turn on **Voice** and **Settings → Voice → Stream lesson voice** before asking for feedback. Streaming defaults off. Choose **Hear it out** as soon as the first sentence is ready. The teacher speaks in clips while the rest of the lesson is being written. The current word is highlighted in green. Hover over any word to highlight it in blue and click to jump there. Piano seeks in the saved audio without spending more credits. If you jump ahead to a line that hasn't been generated, its first recording still uses credits. Older clips without timing information play from the beginning of the clip.

The teacher leads with the most useful difference, plays the comparison, then gives one action. During the examples, the piano roll shows your notes and the changed version on the same time scale. Green marks your playing and blue marks the edit. The line and the keys follow the recording.

The teacher researches an identifiable photographed piece using public music and publisher terms. Links appear with the reply when search was used. The photograph itself goes to the ChatGPT teacher.

Piano sends page images, selected performance evidence, questions and learning history to Codex for reviews. **Settings → Include camera in reviews** defaults off. Even for an existing camera take, the review then leaves out both movies and camera frames. A conversation that previously included camera media continues in a fresh teacher thread with the previous discussion as text, the score, and the requested take's MIDI and audio. Saved recordings remain available for local replay. Enable the setting to include timed camera images and a movie on supported configurations. Other models can receive only the input types they support. The page crop is reused in the same conversation. **Provided** means Codex acknowledged the inputs. **Video sampled** means the movie tool returned frames for that take. It does not mean the model examined every frame. The standalone audio for a long take starts with up to 90 seconds. The teacher can request a more specific interval. End reviews include the take index and representative recordings. Claims about acoustic tone or hidden fingers need other evidence. No automatic MIDI loopback is required. Leave hardware output off unless you know it receives MIDI independently of the input.

Local data lives in ~/Library/Application Support/Piano, outside this repository. Recordings can grow large, particularly the time-stamped JPEG frames. Click usage to export, or use History for session deletion. Deleting a session does not erase provider copies, the separate student profile, the last recap, or cached speech. Review memory separately. Back up the local folder before moving machines.

## Recovery and development

If the teacher is unavailable, check the ChatGPT login and model selection. Capture works offline. Use Retry after reconnecting. Review camera and microphone permissions in macOS System Settings. To disable generated controls, hold Option during startup. Settings lists installed controls with Undo.

Piano runs from `~/Applications` and keeps its editable sources inside the app. A manual build replaces the installed copy, so bring any in-app edits you want to keep from `~/Applications/Piano.app/Contents/Resources` into this checkout first. Quit Piano before rebuilding.

Run the offline suite after building.

```sh
node --test test/lesson.test.mjs
```

## License

Piano's code is available under the [MIT License](LICENSE). See [third-party notices](NOTICE.md) for the notation renderer, piano samples and external tools.
