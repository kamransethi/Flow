import { NoteIndexPublisher } from "../../editor/noteIndexPublisher";

function setup(visible = true) {
  jest.useFakeTimers();
  const state = { visible };
  const send = jest.fn();
  const publisher = new NoteIndexPublisher({
    send,
    isVisible: () => state.visible,
    debounceMs: 300,
  });
  return { state, send, publisher };
}

describe("NoteIndexPublisher", () => {
  afterEach(() => jest.useRealTimers());

  it("sends immediately on ready", () => {
    const { send, publisher } = setup();
    publisher.onReady();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("coalesces rapid visible changes into one trailing send", () => {
    const { send, publisher } = setup();
    publisher.onIndexChanged();
    jest.advanceTimersByTime(200);
    publisher.onIndexChanged();
    jest.advanceTimersByTime(200);
    publisher.onIndexChanged();
    expect(send).not.toHaveBeenCalled();
    jest.advanceTimersByTime(300);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("does not send while hidden, and sends once on becoming visible", () => {
    const { state, send, publisher } = setup(false);
    publisher.onIndexChanged();
    jest.advanceTimersByTime(1000);
    expect(send).not.toHaveBeenCalled();
    state.visible = true;
    publisher.onBecameVisible();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("does not resend on becoming visible when clean", () => {
    const { send, publisher } = setup();
    publisher.onReady();
    publisher.onBecameVisible();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("ready clears a pending debounce and dirty flag", () => {
    const { send, publisher } = setup();
    publisher.onIndexChanged();
    publisher.onReady();
    jest.advanceTimersByTime(1000);
    expect(send).toHaveBeenCalledTimes(1);
    publisher.onBecameVisible();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("dispose cancels pending sends", () => {
    const { send, publisher } = setup();
    publisher.onIndexChanged();
    publisher.dispose();
    jest.advanceTimersByTime(1000);
    expect(send).not.toHaveBeenCalled();
  });
});
