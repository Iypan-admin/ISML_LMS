"""
Official LiveKit Agents Worker process entrypoint.
Initializes LiveKit Cloud worker listening for incoming student voice room dispatches.
"""

import asyncio
import logging
from typing import Optional, Any

from app.core import windows_compat  # Apply compatibility bootstrap
from app.config.settings import Settings, get_settings
from app.conversation.session_manager import SessionManager
from app.agent.voice_agent import VoiceAgentSession
from app.observability.logger import get_logger

logger = get_logger("worker")


class SpeakingAgentWorker:
    """Encapsulates the LiveKit Agent worker process and lifecycle."""

    def __init__(self, settings: Optional[Settings] = None):
        self.settings = settings or get_settings()
        self.session_manager = SessionManager(
            max_concurrent=self.settings.MAX_CONCURRENT_SESSIONS,
            session_timeout_seconds=self.settings.SESSION_TIMEOUT_SECONDS,
        )
        self.is_running = False

    async def entrypoint(self, ctx: Any) -> None:
        """
        Job entrypoint invoked by the LiveKit Agents runner when a new room is assigned.
        ctx is livekit.agents.JobContext.
        """
        room_name = getattr(ctx.room, "name", "unknown_room")
        logger.info(f"Worker received speaking job for room: '{room_name}'")

        from livekit.agents import AutoSubscribe
        await ctx.connect(auto_subscribe=AutoSubscribe.AUDIO_ONLY)
        logger.info(f"Connected to LiveKit Cloud room: '{room_name}'")

        # Wait for the student participant to join if not already present
        participant = None
        for p in ctx.room.remote_participants.values():
            participant = p
            break

        if not participant:
            logger.info(f"Waiting for student participant in room '{room_name}'...")
            # Handled via participant_connected event or first participant

        identity = getattr(participant, "identity", "student_unknown")
        metadata_str = getattr(participant, "metadata", None)

        agent_session = VoiceAgentSession(
            settings=self.settings,
            session_manager=self.session_manager,
            room_name=room_name,
            participant_identity=identity,
            participant_metadata_str=metadata_str,
        )

        try:
            await agent_session.initialize()

            from livekit.agents import Agent, AgentSession
            from livekit.plugins import silero, deepgram, openai as lk_openai

            stt_plugin = (
                deepgram.STT(
                    api_key=self.settings.DEEPGRAM_API_KEY.get_secret_value(),
                    language=agent_session.metadata.language.value if agent_session.metadata else "en",
                )
                if self.settings.DEEPGRAM_API_KEY
                else lk_openai.STT()
            )
            if self.settings.GEMINI_API_KEY:
                llm_plugin = lk_openai.LLM(
                    model="gemini-2.5-flash",
                    api_key=self.settings.GEMINI_API_KEY.get_secret_value(),
                    base_url="https://generativelanguage.googleapis.com/v1beta/openai/",
                )
            else:
                llm_plugin = lk_openai.LLM(
                    api_key=self.settings.OPENAI_API_KEY.get_secret_value()
                    if self.settings.OPENAI_API_KEY
                    else None,
                )
            if self.settings.OPENAI_API_KEY:
                tts_plugin = lk_openai.TTS(
                    api_key=self.settings.OPENAI_API_KEY.get_secret_value(),
                )
            else:
                from livekit.agents import tts as lk_tts
                import edge_tts
                import io

                class _EdgeTTSStream(lk_tts.ChunkedStream):
                    def __init__(self, tts_inst, input_text: str, conn_options):
                        super().__init__(tts=tts_inst, input_text=input_text, conn_options=conn_options)

                    async def _run(self, output_emitter: lk_tts.AudioEmitter) -> None:
                        output_emitter.initialize(
                            request_id="edge-tts",
                            sample_rate=24000,
                            num_channels=1,
                            mime_type="audio/mp3",
                        )
                        comm = edge_tts.Communicate(self._input_text, voice="en-US-JennyNeural")
                        async for chunk in comm.stream():
                            if chunk["type"] == "audio":
                                output_emitter.push(chunk["data"])
                        output_emitter.flush()

                class EdgeTTSPlugin(lk_tts.TTS):
                    def __init__(self):
                        super().__init__(
                            capabilities=lk_tts.TTSCapabilities(streaming=False),
                            sample_rate=24000,
                            num_channels=1,
                        )

                    def synthesize(self, text: str, *, conn_options=None) -> _EdgeTTSStream:
                        return _EdgeTTSStream(self, text, conn_options)

                tts_plugin = EdgeTTSPlugin()

            coach_agent = Agent(
                instructions=agent_session.session.system_prompt
                or "You are a helpful, friendly foreign language speaking coach."
            )

            lk_session = AgentSession(
                vad=silero.VAD.load(),
                stt=stt_plugin,
                llm=llm_plugin,
                tts=tts_plugin,
                allow_interruptions=True,
                min_interruption_duration=0.3,
                min_endpointing_delay=0.4,
            )

            await lk_session.start(room=ctx.room, agent=coach_agent)
            await lk_session.generate_reply(
                instructions="Greet the student warmly and invite them to start speaking."
            )

            # Keep session active while room is connected
            while ctx.room.is_connected:
                await asyncio.sleep(1)

        except asyncio.CancelledError:
            logger.info(f"Session cancelled for room '{room_name}'")
        except Exception as e:
            logger.error(f"Error during voice session in room '{room_name}': {e}", exc_info=True)
        finally:
            await agent_session.close(success=True)
            logger.info(f"Exited voice session for room '{room_name}'")

    def run(self) -> None:
        """Starts the worker using livekit.agents.cli."""
        import os
        from livekit.agents import WorkerOptions, cli

        self.is_running = True
        logger.info(
            f"Starting Speaking Agent Worker '{self.settings.AGENT_NAME}' | "
            f"Env: {self.settings.ENVIRONMENT.value} | Max Concurrent: {self.settings.MAX_CONCURRENT_SESSIONS}"
        )

        ws_url = self.settings.LIVEKIT_URL
        api_key = self.settings.LIVEKIT_API_KEY.get_secret_value() if self.settings.LIVEKIT_API_KEY else None
        api_secret = self.settings.LIVEKIT_API_SECRET.get_secret_value() if self.settings.LIVEKIT_API_SECRET else None

        os.environ["LIVEKIT_URL"] = ws_url
        if api_key:
            os.environ["LIVEKIT_API_KEY"] = api_key
        if api_secret:
            os.environ["LIVEKIT_API_SECRET"] = api_secret

        cli.run_app(
            WorkerOptions(
                entrypoint_fnc=self.entrypoint,
                ws_url=ws_url,
                api_key=api_key,
                api_secret=api_secret,
            )
        )

