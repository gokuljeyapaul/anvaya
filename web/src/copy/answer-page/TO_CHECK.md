# What the page behind a private link says aloud

For a fluent reader, and for whoever makes the recordings afterwards. Whoever opens this page may be 70, and may not read well. So one tap reads it to them, in their own language.

**Nobody has checked any language yet, so the page offers nothing.** It never reads English to somebody who chose Tamil.

## For the reader

Please write each sentence as you would say it to your own father: short, warm, and with the respectful form. It is heard, not read. Nothing is translated by a machine first, so the column for Tamil is empty.

| Where            | English                                                                                                                                      | Tamil |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| On the button    | Hear this page                                                                                                                               |       |
| Beside it        | Read by AI                                                                                                                                   |       |
| First page       | Press the big button to hear it.                                                                                                             |       |
| The same, silent | Press the big button to see it.                                                                                                              |       |
| First page       | Before your family hears it, an AI checks it for harm. For that your words are written down, even if you say no to AI, and then thrown away. |       |
| Before talking   | Now press and talk.                                                                                                                          |       |
| After talking    | May Anvaya write this down and translate it?                                                                                                 |       |
| After talking    | It is done by AI. If you say no, your family still hears you.                                                                                |       |
| After talking    | Please choose yes or no first.                                                                                                               |       |
| At the end       | Thank you.                                                                                                                                   |       |
| At the end       | Your story is on its way to your family. You can close this page.                                                                            |       |

- "It" is the question that somebody in the family asked. They are named on the page, and never in a recording.
- "The big button" is the round one that plays the question, not the one that reads the page.
- The sentence about harm says what really happens, and the owner decided it. Please leave nothing out.

## Afterwards

1. Put the sentences into `words.json`. A sentence that is missing stays `null`, and that part is then not offered.
2. Once the reader has checked all of a language, write the day into its `checked`. If a word changes later, set it back to `null` until they have looked again.
3. Run `npm run record-page`. It shows every sentence and the exact price, and pays only after a typed "yes". It leaves out what nobody checked, and what is recorded already.
4. Listen to every recording, best together with the reader. Then commit the files and `recordings.json`, which has a fingerprint of the words in each.

When a word changes, a test fails until its recording is made anew or deleted. To delete one, take its line out of `recordings.json` too.
