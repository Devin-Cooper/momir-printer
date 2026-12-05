"""Shared printer profile configuration type."""


class PrinterProfile:
    def __init__(
        self,
        name: str,
        print_width: int,
        init_commands: bytes,
        finalize_commands: bytes,
        chunk_size: int = 512,
        chunks_per_burst: int = 1,
        burst_delay: float = 0.05,
        protocol: str = "escpos",
    ):
        self.name = name
        self.print_width = print_width
        self.bytes_per_line = print_width // 8
        self.init_commands = init_commands
        self.finalize_commands = finalize_commands
        self.chunk_size = chunk_size
        self.chunks_per_burst = chunks_per_burst
        self.burst_delay = burst_delay
        self.protocol = protocol
