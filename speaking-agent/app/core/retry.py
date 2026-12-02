"""
Retry strategies and fault tolerance policies for asynchronous provider calls.
"""

import asyncio
import logging
import random
from typing import Callable, TypeVar, Any
from functools import wraps

from app.core.exceptions import ProviderError, ProviderTimeoutError, ProviderRateLimitError

logger = logging.getLogger("speaking-agent.retry")

T = TypeVar("T")


def async_retry_with_backoff(
    max_retries: int = 3,
    initial_delay: float = 0.5,
    max_delay: float = 5.0,
    backoff_factor: float = 2.0,
    jitter: bool = True,
):
    """
    Asynchronous retry decorator with exponential backoff and randomized jitter.
    Only retries on retryable exceptions or transient network timeouts.
    """
    def decorator(func: Callable[..., Any]) -> Callable[..., Any]:
        @wraps(func)
        async def wrapper(*args: Any, **kwargs: Any) -> Any:
            retries = 0
            delay = initial_delay

            while True:
                try:
                    return await func(*args, **kwargs)
                except Exception as exc:
                    retries += 1
                    is_retryable = False

                    if isinstance(exc, (ProviderTimeoutError, ProviderRateLimitError)):
                        is_retryable = True
                    elif isinstance(exc, ProviderError) and exc.is_retryable:
                        is_retryable = True

                    if not is_retryable or retries >= max_retries:
                        logger.error(
                            f"Call to {func.__name__} failed permanently after {retries} attempts: {exc}"
                        )
                        raise

                    actual_delay = delay
                    if jitter:
                        actual_delay += random.uniform(0, delay * 0.2)

                    logger.warning(
                        f"Transient error in {func.__name__} (attempt {retries}/{max_retries}). "
                        f"Retrying in {actual_delay:.2f}s... Error: {exc}"
                    )
                    await asyncio.sleep(actual_delay)
                    delay = min(delay * backoff_factor, max_delay)

        return wrapper
    return decorator

