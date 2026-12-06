from PIL import Image

from momir.protocols import DEFAULT_PROFILE, detect_profile, get_device_names
from momir.protocols.phomemo_protocol import (
    PROFILE_M02,
    PROFILE_M02S,
    PROFILE_M04S,
    WRITE_UUID,
    PhomemoProtocol,
    build_print_commands,
)


def test_protocol_registry_selects_phomemo_profiles_and_device_names():
    assert detect_profile("M04AS") is PROFILE_M04S
    assert detect_profile("M02 Pro") is PROFILE_M02S
    assert detect_profile("M02") is PROFILE_M02
    assert detect_profile(None) is DEFAULT_PROFILE
    assert get_device_names() == (
        "M04S",
        "M04AS",
        "M02S",
        "M02 Pro",
        "M02",
        "T02",
        "Mr.in_",
    )


async def test_phomemo_protocol_sends_print_commands_in_profile_chunks(monkeypatch):
    async def no_sleep(_delay):
        return None

    monkeypatch.setattr("momir.protocols.phomemo_protocol.asyncio.sleep", no_sleep)

    class Client:
        def __init__(self):
            self.writes = []

        async def write_gatt_char(self, characteristic, data, response):
            self.writes.append((characteristic, bytes(data), response))

    client = Client()
    protocol = PhomemoProtocol(client, PROFILE_M02S)
    image = Image.new("1", (PROFILE_M02S.print_width, 4), 1)

    await protocol.start()
    await protocol.print_image(image)
    await protocol.stop()

    expected = build_print_commands(image, PROFILE_M02S)
    assert b"".join(data for _, data, _ in client.writes) == expected
    assert all(characteristic == WRITE_UUID for characteristic, _, _ in client.writes)
    assert all(response is False for _, _, response in client.writes)
    assert all(
        len(data) <= PROFILE_M02S.chunk_size
        for _, data, _ in client.writes
    )
