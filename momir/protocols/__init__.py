"""Printer protocol implementations and protocol selection."""

from momir.printer_profiles import PrinterProfile
from momir.protocols.base import PrinterProtocol
from momir.protocols.phomemo_protocol import (
    DEFAULT_PROFILE,
    PhomemoProtocol,
)

PROTOCOL_TYPES = (PhomemoProtocol,)
DEVICE_NAMES = tuple(
    device_name
    for protocol_type in PROTOCOL_TYPES
    for device_name in protocol_type.get_device_names()
)


def detect_profile(device_name: str | None) -> PrinterProfile:
    """Ask each protocol to match a device name, then use the default profile."""
    for protocol_type in PROTOCOL_TYPES:
        profile = protocol_type.detect_profile(device_name)
        if profile is not None:
            return profile
    return DEFAULT_PROFILE


def get_device_names() -> tuple[str, ...]:
    """Return all device-name patterns supported by registered protocols."""
    return DEVICE_NAMES


def create_protocol(
    protocol_name: str, client, profile: PrinterProfile
) -> PrinterProtocol:
    """Create the wire protocol selected by a printer profile."""
    if protocol_name == DEFAULT_PROFILE.protocol:
        return PhomemoProtocol(client, profile)
    raise ValueError(f"Unsupported printer protocol: {protocol_name}")


__all__ = [
    "PhomemoProtocol",
    "PrinterProtocol",
    "DEVICE_NAMES",
    "DEFAULT_PROFILE",
    "create_protocol",
    "detect_profile",
    "get_device_names",
]
