"""
Sentence-level Streaming Buffer for LLM-to-TTS coordination.
Buffers streamed LLM token deltas into coherent grammatical sentences or clauses,
preserving punctuation, natural pauses, and prosodic boundaries for TTS synthesis.
Supports Western punctuation (. ! ? : ; \n) and Japanese punctuation (。 ！ ？ \n).
"""

import re
from typing import AsyncIterator, List


# Sentence delimiters for Western and Japanese text
SENTENCE_TERMINATORS = {".", "!", "?", "。", "！", "？", "\n"}
CLAUSE_TERMINATORS = {";", ":", ",", "、"}


class SentenceStreamBuffer:
    """
    Coordinates real-time streaming between LLM token outputs and TTS audio generators.
    Prevents word-chopping while minimizing Time to First Audio (TTFA).
    """

    def __init__(self, min_words_per_chunk: int = 3, max_chars_per_chunk: int = 150):
        self.min_words_per_chunk = min_words_per_chunk
        self.max_chars_per_chunk = max_chars_per_chunk
        self._accumulator: List[str] = []

    def feed(self, token: str) -> List[str]:
        """
        Feeds a newly arrived LLM token delta into the buffer.
        Returns a list of complete sentences ready for immediate TTS synthesis.
        """
        if not token:
            return []

        self._accumulator.append(token)
        current_text = "".join(self._accumulator)
        sentences_to_emit: List[str] = []

        # Find sentence boundaries
        # Regex matches terminating punctuation followed by space or end of token
        pattern = r"([.!?。！？\n]+(?:\s+|$))"
        parts = re.split(pattern, current_text)

        # If a complete sentence boundary is formed
        if len(parts) > 2:
            # Reconstruct sentences: parts[0] + parts[1] is the first complete sentence
            i = 0
            while i < len(parts) - 1:
                sentence = (parts[i] + parts[i + 1]).strip()
                if sentence:
                    sentences_to_emit.append(sentence)
                i += 2

            # Remaining part (incomplete trailing clause) stays in accumulator
            remainder = parts[-1]
            self._accumulator = [remainder] if remainder else []

        # Emergency break if accumulated text is too long without punctuation
        elif len(current_text) >= self.max_chars_per_chunk:
            # Try to break at the last comma or space
            split_idx = -1
            for punct in CLAUSE_TERMINATORS:
                idx = current_text.rfind(punct)
                if idx > split_idx:
                    split_idx = idx

            if split_idx > 20:
                sentence = current_text[:split_idx + 1].strip()
                remainder = current_text[split_idx + 1:].strip()
                sentences_to_emit.append(sentence)
                self._accumulator = [remainder] if remainder else []

        return sentences_to_emit

    def flush(self) -> List[str]:
        """
        Flushes any remaining text in the accumulator upon LLM stream completion.
        """
        remaining = "".join(self._accumulator).strip()
        self._accumulator.clear()
        if remaining:
            return [remaining]
        return []


async def buffer_token_stream_to_sentences(
    token_stream: AsyncIterator[str],
) -> AsyncIterator[str]:
    """
    Asynchronous generator that consumes tokens from an LLM stream and yields
    complete, speakable sentence units for incremental TTS delivery.
    """
    buffer = SentenceStreamBuffer()
    async for token in token_stream:
        sentences = buffer.feed(token)
        for s in sentences:
            if s:
                yield s

    final_sentences = buffer.flush()
    for s in final_sentences:
        if s:
            yield s

