import {
  loadExternalResource,
  observeExternalResource,
  resetExternalResourceBrokerForTests,
  subscribeExternalResource,
} from "../../../webview/core/externalResourceBroker";
import { MessageType } from "../../../shared/messageTypes";

describe("externalResourceBroker", () => {
  beforeEach(() => {
    resetExternalResourceBrokerForTests();
  });

  afterEach(() => {
    delete (window as unknown as { IntersectionObserver?: unknown })
      .IntersectionObserver;
  });

  it("deduplicates concurrent reads and correlates the response", () => {
    const events: CustomEvent[] = [];
    window.addEventListener("linkedContent:readFile", (event) => {
      events.push(event as CustomEvent);
    });

    loadExternalResource("./diagram.bpmn");
    loadExternalResource("./diagram.bpmn");

    expect(events).toHaveLength(1);
    const requestId = events[0].detail.requestId as string;
    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.LINKED_FILE_READ,
          filePath: "./diagram.bpmn",
          requestId,
          content: "<bpmn/>",
          revision: "rev-1",
        },
      }),
    );

    const snapshots: unknown[] = [];
    subscribeExternalResource("./diagram.bpmn", (snapshot) => {
      snapshots.push(snapshot);
    })();
    expect(snapshots.at(-1)).toEqual({
      state: "ready",
      content: "<bpmn/>",
      revision: "rev-1",
    });
  });

  it("fans watcher updates out to every subscriber", () => {
    const first = jest.fn();
    const second = jest.fn();
    subscribeExternalResource("./plan.dmn", first);
    subscribeExternalResource("./plan.dmn", second);

    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.LINKED_FILE_CHANGED,
          filePath: "./plan.dmn",
          exists: true,
          content: "<dmn/>",
          revision: "rev-2",
        },
      }),
    );

    expect(first).toHaveBeenLastCalledWith({
      state: "ready",
      content: "<dmn/>",
      revision: "rev-2",
    });
    expect(second).toHaveBeenLastCalledWith({
      state: "ready",
      content: "<dmn/>",
      revision: "rev-2",
    });
  });

  it("reports a missing file without discarding subscribers", () => {
    const listener = jest.fn();
    subscribeExternalResource("./missing.bpmn", listener);

    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.LINKED_FILE_CHANGED,
          filePath: "./missing.bpmn",
          exists: false,
        },
      }),
    );

    expect(listener).toHaveBeenLastCalledWith({ state: "missing" });
  });

  it("uses one observer and loads only after entering the near viewport", () => {
    let callback: IntersectionObserverCallback | undefined;
    const observe = jest.fn();
    const unobserve = jest.fn();
    const disconnect = jest.fn();
    const observerConstructor = jest.fn(
      (nextCallback: IntersectionObserverCallback) => {
        callback = nextCallback;
        return { observe, unobserve, disconnect };
      },
    );
    (
      window as unknown as { IntersectionObserver: unknown }
    ).IntersectionObserver = observerConstructor;

    const firstElement = document.createElement("div");
    const secondElement = document.createElement("div");
    const readEvents: CustomEvent[] = [];
    window.addEventListener("linkedContent:readFile", (event) => {
      readEvents.push(event as CustomEvent);
    });

    const disposeFirst = observeExternalResource(
      firstElement,
      "./first.bpmn",
      jest.fn(),
    );
    const disposeSecond = observeExternalResource(
      secondElement,
      "./second.dmn",
      jest.fn(),
    );

    expect(observerConstructor).toHaveBeenCalledTimes(1);
    expect(observe).toHaveBeenCalledTimes(2);
    expect(readEvents).toHaveLength(0);

    callback?.(
      [
        {
          target: firstElement,
          isIntersecting: true,
          intersectionRatio: 1,
        } as unknown as IntersectionObserverEntry,
      ],
      {} as IntersectionObserver,
    );

    expect(readEvents).toHaveLength(1);
    expect(readEvents[0].detail.filePath).toBe("./first.bpmn");
    expect(unobserve).toHaveBeenCalledWith(firstElement);

    disposeFirst();
    disposeSecond();
  });
});
