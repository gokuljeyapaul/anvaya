# Which AI translates the words of the app best?

Written before the first answer was looked at. A change after that is marked with its day and its reason.

## What is compared

- **Two free ones:** IndicTrans2 (`ai4bharat/indictrans2-en-indic-1B`), which only translates, and `gemma4:31b`, a chat model.
- **The same sentences for both:** every sentence of the grey design that a machine may translate, from English into Tamil. Each once, and each form of a number by itself. They are the public words of the app, and nothing that a family said.
- **Their first answer.** Whatever a second reader improves later isn't part of this.
- **Each as well as it can.** The chat model is told the place and the purpose of a sentence, because it can read them. IndicTrans2 can't, so it gets the sentence alone, with the steps before and after that its makers recommend. That is a real difference between them, and the comparison shows it.
- **What is in curly brackets** gets three ways with IndicTrans2: as it is, as the sign its makers use for what must stay, and as a name that is put back later. Twelve made-up sentences choose the way, by our mechanical check alone. No sentence of the app is among them.
- **Not quite fair:** 20 sentences were tried with the chat model before this was written, and two of its mistakes changed our instructions to it.

## What counts

1. **The mechanical check** (`scripts/app-words/check.ts`): brackets, numbers, letters, length. It is counted by itself, for all sentences.
2. **The judge:** Sarvam's chat model. It sees the English, its place and purpose, and two translations without names. A drawn order says which of them is first. For each it says whether it is right, and otherwise the kinds of mistake: grammar, meaning, who did what to whom, politeness, too literary, a button said as a sentence, a broken placeholder, length. Then it says which one is better, or that they are the same.
3. **The main number** is how many of its sentences each can use as they are: it passes the mechanical check, and the judge finds no mistake. With the interval in which the real share may well be, 19 times out of 20 (Wilson).
4. **One is better** only when, among the sentences where the judge prefers one, chance would make such a difference less than 1 time in 20 (sign test, both sides). Otherwise we say that there is no clear difference.

## The exam for whoever judges or reads

`exam.json` has 12 made-up sentences, each with a right translation and one with a mistake. They were written by an AI, and **no fluent person has read them yet**.

- **A second reader** has to find at least 10 of the 12 mistakes, and may doubt at most 2 of the 12 right ones.
- **The judge** has to prefer the right one in at least 11 of 12. Otherwise its verdict doesn't count, and we say so.

## The first round of the judge

Fixed on 26 December 2026, before it was asked: 100 pairs drawn with the seed 20261226, which also draws which of the two is shown first. Besides the total, it is counted for three kinds, by the English alone: **with a name or number** (it has curly brackets), **short** (up to 3 words, mostly buttons), and **other sentences**. The kinds are too small for a verdict of their own. We also count how often it prefers the first one shown, because a judge that likes the first place says little.

## What it can't say

One language, short sentences of one app, one judge that is an AI too and may like what sounds like itself. Only a fluent person can say that the Tamil is good.

## What changed after the first answers

- **26 December 2026, IndicTrans2's curly brackets.** The makers' own sign kept all 12 of 12, a name 11, and leaving them as they are none. So the sign it is, by the rule above. With a name its sentences read better, because it then knows that somebody is a person, but it joins endings to the name.
- **26 December 2026, the exam is too easy for a second reader.** `deepseek-v4.1-flash` passes it with and without thinking first (12 of 12 found, 1 and 2 right ones doubted). On 162 sentences of the app, it doubted 16 with thinking and 39 without, and many of those 39 doubts were wrong themselves. So it thinks first, although that takes about 40 times as many tokens.
- **26 December 2026, full stops.** IndicTrans2 ended 130 buttons and titles with a full stop that the English doesn't have, and the chat model 22. One line of code takes it away, so it was taken away for both before anybody judges.
- **The exam knows our instructions.** Two of its 12 mistakes are examples in them, so whoever reads the instructions finds those easily.
- **The first model nods.** Shown the doubts of the reader without thinking, it took 160 of 176 proposals, wrong ones too. That both agree in the end proves little. So all that was changed after a doubt is listed for a person, and for Sarvam.
