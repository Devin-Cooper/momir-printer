"""Common interface implemented by printer wire protocols."""

from typing import Protocol

from PIL import Image


class PrinterProtocol(Protocol):
    supports_raw_commands: bool

    async def start(self) -> None: ...

    async def stop(self) -> None: ...

    async def print_image(self, image: Image.Image) -> None: ...

    async def send_raw_commands(self, commands: bytes) -> None: ...
