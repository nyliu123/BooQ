(function polyfill() {
  const relList = document.createElement("link").relList;
  if (relList && relList.supports && relList.supports("modulepreload")) {
    return;
  }
  for (const link of document.querySelectorAll('link[rel="modulepreload"]')) {
    processPreload(link);
  }
  new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type !== "childList") {
        continue;
      }
      for (const node of mutation.addedNodes) {
        if (node.tagName === "LINK" && node.rel === "modulepreload")
          processPreload(node);
      }
    }
  }).observe(document, { childList: true, subtree: true });
  function getFetchOpts(link) {
    const fetchOpts = {};
    if (link.integrity) fetchOpts.integrity = link.integrity;
    if (link.referrerPolicy) fetchOpts.referrerPolicy = link.referrerPolicy;
    if (link.crossOrigin === "use-credentials")
      fetchOpts.credentials = "include";
    else if (link.crossOrigin === "anonymous") fetchOpts.credentials = "omit";
    else fetchOpts.credentials = "same-origin";
    return fetchOpts;
  }
  function processPreload(link) {
    if (link.ep)
      return;
    link.ep = true;
    const fetchOpts = getFetchOpts(link);
    fetch(link.href, fetchOpts);
  }
})();
function uid() {
  return window.crypto.getRandomValues(new Uint32Array(1))[0];
}
function transformCallback(callback, once2 = false) {
  const identifier = uid();
  const prop = `_${identifier}`;
  Object.defineProperty(window, prop, {
    value: (result) => {
      if (once2) {
        Reflect.deleteProperty(window, prop);
      }
      return callback === null || callback === void 0 ? void 0 : callback(result);
    },
    writable: false,
    configurable: true
  });
  return identifier;
}
async function invoke(cmd, args = {}) {
  return new Promise((resolve, reject) => {
    const callback = transformCallback((e) => {
      resolve(e);
      Reflect.deleteProperty(window, `_${error}`);
    }, true);
    const error = transformCallback((e) => {
      reject(e);
      Reflect.deleteProperty(window, `_${callback}`);
    }, true);
    window.__TAURI_IPC__({
      cmd,
      callback,
      error,
      ...args
    });
  });
}
function convertFileSrc(filePath, protocol = "asset") {
  return window.__TAURI__.convertFileSrc(filePath, protocol);
}
async function invokeTauriCommand(command) {
  return invoke("tauri", command);
}
async function _unlisten(event, eventId) {
  return invokeTauriCommand({
    __tauriModule: "Event",
    message: {
      cmd: "unlisten",
      event,
      eventId
    }
  });
}
async function emit(event, windowLabel, payload) {
  await invokeTauriCommand({
    __tauriModule: "Event",
    message: {
      cmd: "emit",
      event,
      windowLabel,
      payload
    }
  });
}
async function listen$1(event, windowLabel, handler) {
  return invokeTauriCommand({
    __tauriModule: "Event",
    message: {
      cmd: "listen",
      event,
      windowLabel,
      handler: transformCallback(handler)
    }
  }).then((eventId) => {
    return async () => _unlisten(event, eventId);
  });
}
async function once(event, windowLabel, handler) {
  return listen$1(event, windowLabel, (eventData) => {
    handler(eventData);
    _unlisten(event, eventData.id).catch(() => {
    });
  });
}
var TauriEvent;
(function(TauriEvent2) {
  TauriEvent2["WINDOW_RESIZED"] = "tauri://resize";
  TauriEvent2["WINDOW_MOVED"] = "tauri://move";
  TauriEvent2["WINDOW_CLOSE_REQUESTED"] = "tauri://close-requested";
  TauriEvent2["WINDOW_CREATED"] = "tauri://window-created";
  TauriEvent2["WINDOW_DESTROYED"] = "tauri://destroyed";
  TauriEvent2["WINDOW_FOCUS"] = "tauri://focus";
  TauriEvent2["WINDOW_BLUR"] = "tauri://blur";
  TauriEvent2["WINDOW_SCALE_FACTOR_CHANGED"] = "tauri://scale-change";
  TauriEvent2["WINDOW_THEME_CHANGED"] = "tauri://theme-changed";
  TauriEvent2["WINDOW_FILE_DROP"] = "tauri://file-drop";
  TauriEvent2["WINDOW_FILE_DROP_HOVER"] = "tauri://file-drop-hover";
  TauriEvent2["WINDOW_FILE_DROP_CANCELLED"] = "tauri://file-drop-cancelled";
  TauriEvent2["MENU"] = "tauri://menu";
  TauriEvent2["CHECK_UPDATE"] = "tauri://update";
  TauriEvent2["UPDATE_AVAILABLE"] = "tauri://update-available";
  TauriEvent2["INSTALL_UPDATE"] = "tauri://update-install";
  TauriEvent2["STATUS_UPDATE"] = "tauri://update-status";
  TauriEvent2["DOWNLOAD_PROGRESS"] = "tauri://update-download-progress";
})(TauriEvent || (TauriEvent = {}));
async function listen(event, handler) {
  return listen$1(event, null, handler);
}
class LogicalSize {
  constructor(width, height) {
    this.type = "Logical";
    this.width = width;
    this.height = height;
  }
}
class PhysicalSize {
  constructor(width, height) {
    this.type = "Physical";
    this.width = width;
    this.height = height;
  }
  /**
   * Converts the physical size to a logical one.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * const factor = await appWindow.scaleFactor();
   * const size = await appWindow.innerSize();
   * const logical = size.toLogical(factor);
   * ```
   *  */
  toLogical(scaleFactor) {
    return new LogicalSize(this.width / scaleFactor, this.height / scaleFactor);
  }
}
class LogicalPosition {
  constructor(x, y) {
    this.type = "Logical";
    this.x = x;
    this.y = y;
  }
}
class PhysicalPosition {
  constructor(x, y) {
    this.type = "Physical";
    this.x = x;
    this.y = y;
  }
  /**
   * Converts the physical position to a logical one.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * const factor = await appWindow.scaleFactor();
   * const position = await appWindow.innerPosition();
   * const logical = position.toLogical(factor);
   * ```
   * */
  toLogical(scaleFactor) {
    return new LogicalPosition(this.x / scaleFactor, this.y / scaleFactor);
  }
}
var UserAttentionType;
(function(UserAttentionType2) {
  UserAttentionType2[UserAttentionType2["Critical"] = 1] = "Critical";
  UserAttentionType2[UserAttentionType2["Informational"] = 2] = "Informational";
})(UserAttentionType || (UserAttentionType = {}));
function getAll() {
  return window.__TAURI_METADATA__.__windows.map((w) => new WebviewWindow(w.label, {
    // @ts-expect-error `skip` is not defined in the public API but it is handled by the constructor
    skip: true
  }));
}
const localTauriEvents = ["tauri://created", "tauri://error"];
class WebviewWindowHandle {
  constructor(label) {
    this.label = label;
    this.listeners = /* @__PURE__ */ Object.create(null);
  }
  /**
   * Listen to an event emitted by the backend or webview.
   * The event must either be a global event or an event targetting this window.
   *
   * See {@link WebviewWindow.emit | `emit`} for more information.
   *
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * const unlisten = await appWindow.listen<string>('state-changed', (event) => {
   *   console.log(`Got error: ${payload}`);
   * });
   *
   * // you need to call unlisten if your handler goes out of scope e.g. the component is unmounted
   * unlisten();
   * ```
   *
   * Note that removing the listener is required if your listener goes out of scope e.g. the component is unmounted.
   *
   * @param event Event name. Must include only alphanumeric characters, `-`, `/`, `:` and `_`.
   * @param handler Event handler.
   * @returns A promise resolving to a function to unlisten to the event.
   */
  async listen(event, handler) {
    if (this._handleTauriEvent(event, handler)) {
      return Promise.resolve(() => {
        const listeners = this.listeners[event];
        listeners.splice(listeners.indexOf(handler), 1);
      });
    }
    return listen$1(event, this.label, handler);
  }
  /**
   * Listen to an one-off event.
   * See {@link WebviewWindow.listen | `listen`} for more information.
   *
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * const unlisten = await appWindow.once<null>('initialized', (event) => {
   *   console.log(`Window initialized!`);
   * });
   *
   * // you need to call unlisten if your handler goes out of scope e.g. the component is unmounted
   * unlisten();
   * ```
   *
   * Note that removing the listener is required if your listener goes out of scope e.g. the component is unmounted.
   *
   * @param event Event name. Must include only alphanumeric characters, `-`, `/`, `:` and `_`.
   * @param handler Event handler.
   * @returns A promise resolving to a function to unlisten to the event.
   */
  async once(event, handler) {
    if (this._handleTauriEvent(event, handler)) {
      return Promise.resolve(() => {
        const listeners = this.listeners[event];
        listeners.splice(listeners.indexOf(handler), 1);
      });
    }
    return once(event, this.label, handler);
  }
  /**
   * Emits an event to the backend and all Tauri windows.
   * The event will have this window's {@link WebviewWindow.label | label} as {@link Event.windowLabel | source window label}.
   *
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * await appWindow.emit('window-loaded', { loggedIn: true, token: 'authToken' });
   * ```
   *
   * This function can also be used to communicate between windows:
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * await appWindow.listen('sync-data', (event) => { });
   *
   * // on another window...
   * import { WebviewWindow } from '@tauri-apps/api/window';
   * const otherWindow = WebviewWindow.getByLabel('other')
   * await otherWindow.emit('sync-data');
   * ```
   *
   * Global listeners are also triggered:
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * import { listen } from '@tauri-apps/api/event';
   * await listen('ping', (event) => { });
   *
   * await appWindow.emit('ping');
   * ```
   *
   * @param event Event name. Must include only alphanumeric characters, `-`, `/`, `:` and `_`.
   * @param payload Event payload.
   */
  async emit(event, payload) {
    if (localTauriEvents.includes(event)) {
      for (const handler of this.listeners[event] || []) {
        handler({ event, id: -1, windowLabel: this.label, payload });
      }
      return Promise.resolve();
    }
    return emit(event, this.label, payload);
  }
  /** @ignore */
  _handleTauriEvent(event, handler) {
    if (localTauriEvents.includes(event)) {
      if (!(event in this.listeners)) {
        this.listeners[event] = [handler];
      } else {
        this.listeners[event].push(handler);
      }
      return true;
    }
    return false;
  }
}
class WindowManager extends WebviewWindowHandle {
  // Getters
  /**
   * The scale factor that can be used to map physical pixels to logical pixels.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * const factor = await appWindow.scaleFactor();
   * ```
   *
   * @returns The window's monitor scale factor.
   * */
  async scaleFactor() {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "scaleFactor"
          }
        }
      }
    });
  }
  /**
   * The position of the top-left hand corner of the window's client area relative to the top-left hand corner of the desktop.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * const position = await appWindow.innerPosition();
   * ```
   *
   * @returns The window's inner position.
   *  */
  async innerPosition() {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "innerPosition"
          }
        }
      }
    }).then(({ x, y }) => new PhysicalPosition(x, y));
  }
  /**
   * The position of the top-left hand corner of the window relative to the top-left hand corner of the desktop.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * const position = await appWindow.outerPosition();
   * ```
   *
   * @returns The window's outer position.
   *  */
  async outerPosition() {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "outerPosition"
          }
        }
      }
    }).then(({ x, y }) => new PhysicalPosition(x, y));
  }
  /**
   * The physical size of the window's client area.
   * The client area is the content of the window, excluding the title bar and borders.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * const size = await appWindow.innerSize();
   * ```
   *
   * @returns The window's inner size.
   */
  async innerSize() {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "innerSize"
          }
        }
      }
    }).then(({ width, height }) => new PhysicalSize(width, height));
  }
  /**
   * The physical size of the entire window.
   * These dimensions include the title bar and borders. If you don't want that (and you usually don't), use inner_size instead.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * const size = await appWindow.outerSize();
   * ```
   *
   * @returns The window's outer size.
   */
  async outerSize() {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "outerSize"
          }
        }
      }
    }).then(({ width, height }) => new PhysicalSize(width, height));
  }
  /**
   * Gets the window's current fullscreen state.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * const fullscreen = await appWindow.isFullscreen();
   * ```
   *
   * @returns Whether the window is in fullscreen mode or not.
   *  */
  async isFullscreen() {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "isFullscreen"
          }
        }
      }
    });
  }
  /**
   * Gets the window's current minimized state.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * const minimized = await appWindow.isMinimized();
   * ```
   *
   * @since 1.3.0
   * */
  async isMinimized() {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "isMinimized"
          }
        }
      }
    });
  }
  /**
   * Gets the window's current maximized state.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * const maximized = await appWindow.isMaximized();
   * ```
   *
   * @returns Whether the window is maximized or not.
   * */
  async isMaximized() {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "isMaximized"
          }
        }
      }
    });
  }
  /**
   * Gets the window's current focus state.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * const focused = await appWindow.isFocused();
   * ```
   *
   * @returns Whether the window is focused or not.
   *
   * @since 1.4
   * */
  async isFocused() {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "isFocused"
          }
        }
      }
    });
  }
  /**
   * Gets the window's current decorated state.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * const decorated = await appWindow.isDecorated();
   * ```
   *
   * @returns Whether the window is decorated or not.
   *  */
  async isDecorated() {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "isDecorated"
          }
        }
      }
    });
  }
  /**
   * Gets the window's current resizable state.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * const resizable = await appWindow.isResizable();
   * ```
   *
   * @returns Whether the window is resizable or not.
   *  */
  async isResizable() {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "isResizable"
          }
        }
      }
    });
  }
  /**
   * Gets the window’s native maximize button state.
   *
   * #### Platform-specific
   *
   * - **Linux / iOS / Android:** Unsupported.
   *
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * const maximizable = await appWindow.isMaximizable();
   * ```
   *
   * @returns Whether the window's native maximize button is enabled or not.
   *  */
  async isMaximizable() {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "isMaximizable"
          }
        }
      }
    });
  }
  /**
   * Gets the window’s native minimize button state.
   *
   * #### Platform-specific
   *
   * - **Linux / iOS / Android:** Unsupported.
   *
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * const minimizable = await appWindow.isMinimizable();
   * ```
   *
   * @returns Whether the window's native minimize button is enabled or not.
   *  */
  async isMinimizable() {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "isMinimizable"
          }
        }
      }
    });
  }
  /**
   * Gets the window’s native close button state.
   *
   * #### Platform-specific
   *
   * - **Linux / iOS / Android:** Unsupported.
   *
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * const closable = await appWindow.isClosable();
   * ```
   *
   * @returns Whether the window's native close button is enabled or not.
   *  */
  async isClosable() {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "isClosable"
          }
        }
      }
    });
  }
  /**
   * Gets the window's current visible state.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * const visible = await appWindow.isVisible();
   * ```
   *
   * @returns Whether the window is visible or not.
   *  */
  async isVisible() {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "isVisible"
          }
        }
      }
    });
  }
  /**
   * Gets the window's current title.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * const title = await appWindow.title();
   * ```
   *
   * @since 1.3.0
   * */
  async title() {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "title"
          }
        }
      }
    });
  }
  /**
   * Gets the window's current theme.
   *
   * #### Platform-specific
   *
   * - **macOS:** Theme was introduced on macOS 10.14. Returns `light` on macOS 10.13 and below.
   *
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * const theme = await appWindow.theme();
   * ```
   *
   * @returns The window theme.
   * */
  async theme() {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "theme"
          }
        }
      }
    });
  }
  // Setters
  /**
   * Centers the window.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * await appWindow.center();
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   */
  async center() {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "center"
          }
        }
      }
    });
  }
  /**
   *  Requests user attention to the window, this has no effect if the application
   * is already focused. How requesting for user attention manifests is platform dependent,
   * see `UserAttentionType` for details.
   *
   * Providing `null` will unset the request for user attention. Unsetting the request for
   * user attention might not be done automatically by the WM when the window receives input.
   *
   * #### Platform-specific
   *
   * - **macOS:** `null` has no effect.
   * - **Linux:** Urgency levels have the same effect.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * await appWindow.requestUserAttention();
   * ```
   *
   * @param requestType
   * @returns A promise indicating the success or failure of the operation.
   */
  async requestUserAttention(requestType) {
    let requestType_ = null;
    if (requestType) {
      if (requestType === UserAttentionType.Critical) {
        requestType_ = { type: "Critical" };
      } else {
        requestType_ = { type: "Informational" };
      }
    }
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "requestUserAttention",
            payload: requestType_
          }
        }
      }
    });
  }
  /**
   * Updates the window resizable flag.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * await appWindow.setResizable(false);
   * ```
   *
   * @param resizable
   * @returns A promise indicating the success or failure of the operation.
   */
  async setResizable(resizable) {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "setResizable",
            payload: resizable
          }
        }
      }
    });
  }
  /**
   * Sets whether the window's native maximize button is enabled or not.
   * If resizable is set to false, this setting is ignored.
   *
   * #### Platform-specific
   *
   * - **macOS:** Disables the "zoom" button in the window titlebar, which is also used to enter fullscreen mode.
   * - **Linux / iOS / Android:** Unsupported.
   *
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * await appWindow.setMaximizable(false);
   * ```
   *
   * @param maximizable
   * @returns A promise indicating the success or failure of the operation.
   */
  async setMaximizable(maximizable) {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "setMaximizable",
            payload: maximizable
          }
        }
      }
    });
  }
  /**
   * Sets whether the window's native minimize button is enabled or not.
   *
   * #### Platform-specific
   *
   * - **Linux / iOS / Android:** Unsupported.
   *
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * await appWindow.setMinimizable(false);
   * ```
   *
   * @param minimizable
   * @returns A promise indicating the success or failure of the operation.
   */
  async setMinimizable(minimizable) {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "setMinimizable",
            payload: minimizable
          }
        }
      }
    });
  }
  /**
   * Sets whether the window's native close button is enabled or not.
   *
   * #### Platform-specific
   *
   * - **Linux:** GTK+ will do its best to convince the window manager not to show a close button. Depending on the system, this function may not have any effect when called on a window that is already visible
   * - **iOS / Android:** Unsupported.
   *
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * await appWindow.setClosable(false);
   * ```
   *
   * @param closable
   * @returns A promise indicating the success or failure of the operation.
   */
  async setClosable(closable) {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "setClosable",
            payload: closable
          }
        }
      }
    });
  }
  /**
   * Sets the window title.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * await appWindow.setTitle('Tauri');
   * ```
   *
   * @param title The new title
   * @returns A promise indicating the success or failure of the operation.
   */
  async setTitle(title) {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "setTitle",
            payload: title
          }
        }
      }
    });
  }
  /**
   * Maximizes the window.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * await appWindow.maximize();
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   */
  async maximize() {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "maximize"
          }
        }
      }
    });
  }
  /**
   * Unmaximizes the window.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * await appWindow.unmaximize();
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   */
  async unmaximize() {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "unmaximize"
          }
        }
      }
    });
  }
  /**
   * Toggles the window maximized state.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * await appWindow.toggleMaximize();
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   */
  async toggleMaximize() {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "toggleMaximize"
          }
        }
      }
    });
  }
  /**
   * Minimizes the window.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * await appWindow.minimize();
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   */
  async minimize() {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "minimize"
          }
        }
      }
    });
  }
  /**
   * Unminimizes the window.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * await appWindow.unminimize();
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   */
  async unminimize() {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "unminimize"
          }
        }
      }
    });
  }
  /**
   * Sets the window visibility to true.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * await appWindow.show();
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   */
  async show() {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "show"
          }
        }
      }
    });
  }
  /**
   * Sets the window visibility to false.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * await appWindow.hide();
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   */
  async hide() {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "hide"
          }
        }
      }
    });
  }
  /**
   * Closes the window.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * await appWindow.close();
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   */
  async close() {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "close"
          }
        }
      }
    });
  }
  /**
   * Whether the window should have borders and bars.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * await appWindow.setDecorations(false);
   * ```
   *
   * @param decorations Whether the window should have borders and bars.
   * @returns A promise indicating the success or failure of the operation.
   */
  async setDecorations(decorations) {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "setDecorations",
            payload: decorations
          }
        }
      }
    });
  }
  /**
   * Whether the window should always be on top of other windows.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * await appWindow.setAlwaysOnTop(true);
   * ```
   *
   * @param alwaysOnTop Whether the window should always be on top of other windows or not.
   * @returns A promise indicating the success or failure of the operation.
   */
  async setAlwaysOnTop(alwaysOnTop) {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "setAlwaysOnTop",
            payload: alwaysOnTop
          }
        }
      }
    });
  }
  /**
   * Prevents the window contents from being captured by other apps.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * await appWindow.setContentProtected(true);
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   *
   * @since 1.2.0
   */
  async setContentProtected(protected_) {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "setContentProtected",
            payload: protected_
          }
        }
      }
    });
  }
  /**
   * Resizes the window with a new inner size.
   * @example
   * ```typescript
   * import { appWindow, LogicalSize } from '@tauri-apps/api/window';
   * await appWindow.setSize(new LogicalSize(600, 500));
   * ```
   *
   * @param size The logical or physical inner size.
   * @returns A promise indicating the success or failure of the operation.
   */
  async setSize(size) {
    if (!size || size.type !== "Logical" && size.type !== "Physical") {
      throw new Error("the `size` argument must be either a LogicalSize or a PhysicalSize instance");
    }
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "setSize",
            payload: {
              type: size.type,
              data: {
                width: size.width,
                height: size.height
              }
            }
          }
        }
      }
    });
  }
  /**
   * Sets the window minimum inner size. If the `size` argument is not provided, the constraint is unset.
   * @example
   * ```typescript
   * import { appWindow, PhysicalSize } from '@tauri-apps/api/window';
   * await appWindow.setMinSize(new PhysicalSize(600, 500));
   * ```
   *
   * @param size The logical or physical inner size, or `null` to unset the constraint.
   * @returns A promise indicating the success or failure of the operation.
   */
  async setMinSize(size) {
    if (size && size.type !== "Logical" && size.type !== "Physical") {
      throw new Error("the `size` argument must be either a LogicalSize or a PhysicalSize instance");
    }
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "setMinSize",
            payload: size ? {
              type: size.type,
              data: {
                width: size.width,
                height: size.height
              }
            } : null
          }
        }
      }
    });
  }
  /**
   * Sets the window maximum inner size. If the `size` argument is undefined, the constraint is unset.
   * @example
   * ```typescript
   * import { appWindow, LogicalSize } from '@tauri-apps/api/window';
   * await appWindow.setMaxSize(new LogicalSize(600, 500));
   * ```
   *
   * @param size The logical or physical inner size, or `null` to unset the constraint.
   * @returns A promise indicating the success or failure of the operation.
   */
  async setMaxSize(size) {
    if (size && size.type !== "Logical" && size.type !== "Physical") {
      throw new Error("the `size` argument must be either a LogicalSize or a PhysicalSize instance");
    }
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "setMaxSize",
            payload: size ? {
              type: size.type,
              data: {
                width: size.width,
                height: size.height
              }
            } : null
          }
        }
      }
    });
  }
  /**
   * Sets the window outer position.
   * @example
   * ```typescript
   * import { appWindow, LogicalPosition } from '@tauri-apps/api/window';
   * await appWindow.setPosition(new LogicalPosition(600, 500));
   * ```
   *
   * @param position The new position, in logical or physical pixels.
   * @returns A promise indicating the success or failure of the operation.
   */
  async setPosition(position) {
    if (!position || position.type !== "Logical" && position.type !== "Physical") {
      throw new Error("the `position` argument must be either a LogicalPosition or a PhysicalPosition instance");
    }
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "setPosition",
            payload: {
              type: position.type,
              data: {
                x: position.x,
                y: position.y
              }
            }
          }
        }
      }
    });
  }
  /**
   * Sets the window fullscreen state.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * await appWindow.setFullscreen(true);
   * ```
   *
   * @param fullscreen Whether the window should go to fullscreen or not.
   * @returns A promise indicating the success or failure of the operation.
   */
  async setFullscreen(fullscreen) {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "setFullscreen",
            payload: fullscreen
          }
        }
      }
    });
  }
  /**
   * Bring the window to front and focus.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * await appWindow.setFocus();
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   */
  async setFocus() {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "setFocus"
          }
        }
      }
    });
  }
  /**
   * Sets the window icon.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * await appWindow.setIcon('/tauri/awesome.png');
   * ```
   *
   * Note that you need the `icon-ico` or `icon-png` Cargo features to use this API.
   * To enable it, change your Cargo.toml file:
   * ```toml
   * [dependencies]
   * tauri = { version = "...", features = ["...", "icon-png"] }
   * ```
   *
   * @param icon Icon bytes or path to the icon file.
   * @returns A promise indicating the success or failure of the operation.
   */
  async setIcon(icon) {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "setIcon",
            payload: {
              // correctly serialize Uint8Arrays
              icon: typeof icon === "string" ? icon : Array.from(icon)
            }
          }
        }
      }
    });
  }
  /**
   * Whether the window icon should be hidden from the taskbar or not.
   *
   * #### Platform-specific
   *
   * - **macOS:** Unsupported.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * await appWindow.setSkipTaskbar(true);
   * ```
   *
   * @param skip true to hide window icon, false to show it.
   * @returns A promise indicating the success or failure of the operation.
   */
  async setSkipTaskbar(skip) {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "setSkipTaskbar",
            payload: skip
          }
        }
      }
    });
  }
  /**
   * Grabs the cursor, preventing it from leaving the window.
   *
   * There's no guarantee that the cursor will be hidden. You should
   * hide it by yourself if you want so.
   *
   * #### Platform-specific
   *
   * - **Linux:** Unsupported.
   * - **macOS:** This locks the cursor in a fixed location, which looks visually awkward.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * await appWindow.setCursorGrab(true);
   * ```
   *
   * @param grab `true` to grab the cursor icon, `false` to release it.
   * @returns A promise indicating the success or failure of the operation.
   */
  async setCursorGrab(grab) {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "setCursorGrab",
            payload: grab
          }
        }
      }
    });
  }
  /**
   * Modifies the cursor's visibility.
   *
   * #### Platform-specific
   *
   * - **Windows:** The cursor is only hidden within the confines of the window.
   * - **macOS:** The cursor is hidden as long as the window has input focus, even if the cursor is
   *   outside of the window.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * await appWindow.setCursorVisible(false);
   * ```
   *
   * @param visible If `false`, this will hide the cursor. If `true`, this will show the cursor.
   * @returns A promise indicating the success or failure of the operation.
   */
  async setCursorVisible(visible) {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "setCursorVisible",
            payload: visible
          }
        }
      }
    });
  }
  /**
   * Modifies the cursor icon of the window.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * await appWindow.setCursorIcon('help');
   * ```
   *
   * @param icon The new cursor icon.
   * @returns A promise indicating the success or failure of the operation.
   */
  async setCursorIcon(icon) {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "setCursorIcon",
            payload: icon
          }
        }
      }
    });
  }
  /**
   * Changes the position of the cursor in window coordinates.
   * @example
   * ```typescript
   * import { appWindow, LogicalPosition } from '@tauri-apps/api/window';
   * await appWindow.setCursorPosition(new LogicalPosition(600, 300));
   * ```
   *
   * @param position The new cursor position.
   * @returns A promise indicating the success or failure of the operation.
   */
  async setCursorPosition(position) {
    if (!position || position.type !== "Logical" && position.type !== "Physical") {
      throw new Error("the `position` argument must be either a LogicalPosition or a PhysicalPosition instance");
    }
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "setCursorPosition",
            payload: {
              type: position.type,
              data: {
                x: position.x,
                y: position.y
              }
            }
          }
        }
      }
    });
  }
  /**
   * Changes the cursor events behavior.
   *
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * await appWindow.setIgnoreCursorEvents(true);
   * ```
   *
   * @param ignore `true` to ignore the cursor events; `false` to process them as usual.
   * @returns A promise indicating the success or failure of the operation.
   */
  async setIgnoreCursorEvents(ignore) {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "setIgnoreCursorEvents",
            payload: ignore
          }
        }
      }
    });
  }
  /**
   * Starts dragging the window.
   * @example
   * ```typescript
   * import { appWindow } from '@tauri-apps/api/window';
   * await appWindow.startDragging();
   * ```
   *
   * @return A promise indicating the success or failure of the operation.
   */
  async startDragging() {
    return invokeTauriCommand({
      __tauriModule: "Window",
      message: {
        cmd: "manage",
        data: {
          label: this.label,
          cmd: {
            type: "startDragging"
          }
        }
      }
    });
  }
  // Listeners
  /**
   * Listen to window resize.
   *
   * @example
   * ```typescript
   * import { appWindow } from "@tauri-apps/api/window";
   * const unlisten = await appWindow.onResized(({ payload: size }) => {
   *  console.log('Window resized', size);
   * });
   *
   * // you need to call unlisten if your handler goes out of scope e.g. the component is unmounted
   * unlisten();
   * ```
   *
   * @returns A promise resolving to a function to unlisten to the event.
   * Note that removing the listener is required if your listener goes out of scope e.g. the component is unmounted.
   *
   * @since 1.0.2
   */
  async onResized(handler) {
    return this.listen(TauriEvent.WINDOW_RESIZED, (e) => {
      e.payload = mapPhysicalSize(e.payload);
      handler(e);
    });
  }
  /**
   * Listen to window move.
   *
   * @example
   * ```typescript
   * import { appWindow } from "@tauri-apps/api/window";
   * const unlisten = await appWindow.onMoved(({ payload: position }) => {
   *  console.log('Window moved', position);
   * });
   *
   * // you need to call unlisten if your handler goes out of scope e.g. the component is unmounted
   * unlisten();
   * ```
   *
   * @returns A promise resolving to a function to unlisten to the event.
   * Note that removing the listener is required if your listener goes out of scope e.g. the component is unmounted.
   *
   * @since 1.0.2
   */
  async onMoved(handler) {
    return this.listen(TauriEvent.WINDOW_MOVED, (e) => {
      e.payload = mapPhysicalPosition(e.payload);
      handler(e);
    });
  }
  /**
   * Listen to window close requested. Emitted when the user requests to closes the window.
   *
   * @example
   * ```typescript
   * import { appWindow } from "@tauri-apps/api/window";
   * import { confirm } from '@tauri-apps/api/dialog';
   * const unlisten = await appWindow.onCloseRequested(async (event) => {
   *   const confirmed = await confirm('Are you sure?');
   *   if (!confirmed) {
   *     // user did not confirm closing the window; let's prevent it
   *     event.preventDefault();
   *   }
   * });
   *
   * // you need to call unlisten if your handler goes out of scope e.g. the component is unmounted
   * unlisten();
   * ```
   *
   * @returns A promise resolving to a function to unlisten to the event.
   * Note that removing the listener is required if your listener goes out of scope e.g. the component is unmounted.
   *
   * @since 1.0.2
   */
  /* eslint-disable @typescript-eslint/promise-function-async */
  async onCloseRequested(handler) {
    return this.listen(TauriEvent.WINDOW_CLOSE_REQUESTED, (event) => {
      const evt = new CloseRequestedEvent(event);
      void Promise.resolve(handler(evt)).then(() => {
        if (!evt.isPreventDefault()) {
          return this.close();
        }
      });
    });
  }
  /* eslint-enable */
  /**
   * Listen to window focus change.
   *
   * @example
   * ```typescript
   * import { appWindow } from "@tauri-apps/api/window";
   * const unlisten = await appWindow.onFocusChanged(({ payload: focused }) => {
   *  console.log('Focus changed, window is focused? ' + focused);
   * });
   *
   * // you need to call unlisten if your handler goes out of scope e.g. the component is unmounted
   * unlisten();
   * ```
   *
   * @returns A promise resolving to a function to unlisten to the event.
   * Note that removing the listener is required if your listener goes out of scope e.g. the component is unmounted.
   *
   * @since 1.0.2
   */
  async onFocusChanged(handler) {
    const unlistenFocus = await this.listen(TauriEvent.WINDOW_FOCUS, (event) => {
      handler({ ...event, payload: true });
    });
    const unlistenBlur = await this.listen(TauriEvent.WINDOW_BLUR, (event) => {
      handler({ ...event, payload: false });
    });
    return () => {
      unlistenFocus();
      unlistenBlur();
    };
  }
  /**
   * Listen to window scale change. Emitted when the window's scale factor has changed.
   * The following user actions can cause DPI changes:
   * - Changing the display's resolution.
   * - Changing the display's scale factor (e.g. in Control Panel on Windows).
   * - Moving the window to a display with a different scale factor.
   *
   * @example
   * ```typescript
   * import { appWindow } from "@tauri-apps/api/window";
   * const unlisten = await appWindow.onScaleChanged(({ payload }) => {
   *  console.log('Scale changed', payload.scaleFactor, payload.size);
   * });
   *
   * // you need to call unlisten if your handler goes out of scope e.g. the component is unmounted
   * unlisten();
   * ```
   *
   * @returns A promise resolving to a function to unlisten to the event.
   * Note that removing the listener is required if your listener goes out of scope e.g. the component is unmounted.
   *
   * @since 1.0.2
   */
  async onScaleChanged(handler) {
    return this.listen(TauriEvent.WINDOW_SCALE_FACTOR_CHANGED, handler);
  }
  /**
   * Listen to the window menu item click. The payload is the item id.
   *
   * @example
   * ```typescript
   * import { appWindow } from "@tauri-apps/api/window";
   * const unlisten = await appWindow.onMenuClicked(({ payload: menuId }) => {
   *  console.log('Menu clicked: ' + menuId);
   * });
   *
   * // you need to call unlisten if your handler goes out of scope e.g. the component is unmounted
   * unlisten();
   * ```
   *
   * @returns A promise resolving to a function to unlisten to the event.
   * Note that removing the listener is required if your listener goes out of scope e.g. the component is unmounted.
   *
   * @since 1.0.2
   */
  async onMenuClicked(handler) {
    return this.listen(TauriEvent.MENU, handler);
  }
  /**
   * Listen to a file drop event.
   * The listener is triggered when the user hovers the selected files on the window,
   * drops the files or cancels the operation.
   *
   * @example
   * ```typescript
   * import { appWindow } from "@tauri-apps/api/window";
   * const unlisten = await appWindow.onFileDropEvent((event) => {
   *  if (event.payload.type === 'hover') {
   *    console.log('User hovering', event.payload.paths);
   *  } else if (event.payload.type === 'drop') {
   *    console.log('User dropped', event.payload.paths);
   *  } else {
   *    console.log('File drop cancelled');
   *  }
   * });
   *
   * // you need to call unlisten if your handler goes out of scope e.g. the component is unmounted
   * unlisten();
   * ```
   *
   * @returns A promise resolving to a function to unlisten to the event.
   * Note that removing the listener is required if your listener goes out of scope e.g. the component is unmounted.
   *
   * @since 1.0.2
   */
  async onFileDropEvent(handler) {
    const unlistenFileDrop = await this.listen(TauriEvent.WINDOW_FILE_DROP, (event) => {
      handler({ ...event, payload: { type: "drop", paths: event.payload } });
    });
    const unlistenFileHover = await this.listen(TauriEvent.WINDOW_FILE_DROP_HOVER, (event) => {
      handler({ ...event, payload: { type: "hover", paths: event.payload } });
    });
    const unlistenCancel = await this.listen(TauriEvent.WINDOW_FILE_DROP_CANCELLED, (event) => {
      handler({ ...event, payload: { type: "cancel" } });
    });
    return () => {
      unlistenFileDrop();
      unlistenFileHover();
      unlistenCancel();
    };
  }
  /**
   * Listen to the system theme change.
   *
   * @example
   * ```typescript
   * import { appWindow } from "@tauri-apps/api/window";
   * const unlisten = await appWindow.onThemeChanged(({ payload: theme }) => {
   *  console.log('New theme: ' + theme);
   * });
   *
   * // you need to call unlisten if your handler goes out of scope e.g. the component is unmounted
   * unlisten();
   * ```
   *
   * @returns A promise resolving to a function to unlisten to the event.
   * Note that removing the listener is required if your listener goes out of scope e.g. the component is unmounted.
   *
   * @since 1.0.2
   */
  async onThemeChanged(handler) {
    return this.listen(TauriEvent.WINDOW_THEME_CHANGED, handler);
  }
}
class CloseRequestedEvent {
  constructor(event) {
    this._preventDefault = false;
    this.event = event.event;
    this.windowLabel = event.windowLabel;
    this.id = event.id;
  }
  preventDefault() {
    this._preventDefault = true;
  }
  isPreventDefault() {
    return this._preventDefault;
  }
}
class WebviewWindow extends WindowManager {
  /**
   * Creates a new WebviewWindow.
   * @example
   * ```typescript
   * import { WebviewWindow } from '@tauri-apps/api/window';
   * const webview = new WebviewWindow('my-label', {
   *   url: 'https://github.com/tauri-apps/tauri'
   * });
   * webview.once('tauri://created', function () {
   *  // webview window successfully created
   * });
   * webview.once('tauri://error', function (e) {
   *  // an error happened creating the webview window
   * });
   * ```
   *
   * * @param label The unique webview window label. Must be alphanumeric: `a-zA-Z-/:_`.
   * @returns The WebviewWindow instance to communicate with the webview.
   */
  constructor(label, options = {}) {
    super(label);
    if (!(options === null || options === void 0 ? void 0 : options.skip)) {
      invokeTauriCommand({
        __tauriModule: "Window",
        message: {
          cmd: "createWebview",
          data: {
            options: {
              label,
              ...options
            }
          }
        }
      }).then(async () => this.emit("tauri://created")).catch(async (e) => this.emit("tauri://error", e));
    }
  }
  /**
   * Gets the WebviewWindow for the webview associated with the given label.
   * @example
   * ```typescript
   * import { WebviewWindow } from '@tauri-apps/api/window';
   * const mainWindow = WebviewWindow.getByLabel('main');
   * ```
   *
   * @param label The webview window label.
   * @returns The WebviewWindow instance to communicate with the webview or null if the webview doesn't exist.
   */
  static getByLabel(label) {
    if (getAll().some((w) => w.label === label)) {
      return new WebviewWindow(label, { skip: true });
    }
    return null;
  }
  /**
   *  Gets the focused window.
   * @example
   * ```typescript
   * import { WebviewWindow } from '@tauri-apps/api/window';
   * const focusedWindow = WebviewWindow.getFocusedWindow();
   * ```
   *
   * @returns The WebviewWindow instance to communicate with the webview or `undefined` if there is not any focused window.
   *
   * @since 1.4
   */
  static async getFocusedWindow() {
    for (const w of getAll()) {
      if (await w.isFocused()) {
        return w;
      }
    }
    return null;
  }
}
let appWindow;
if ("__TAURI_METADATA__" in window) {
  appWindow = new WebviewWindow(window.__TAURI_METADATA__.__currentWindow.label, {
    // @ts-expect-error `skip` is not defined in the public API but it is handled by the constructor
    skip: true
  });
} else {
  console.warn(`Could not find "window.__TAURI_METADATA__". The "appWindow" value will reference the "main" window label.
Note that this is not an issue if running this frontend on a browser instead of a Tauri window.`);
  appWindow = new WebviewWindow("main", {
    // @ts-expect-error `skip` is not defined in the public API but it is handled by the constructor
    skip: true
  });
}
function mapPhysicalPosition(m) {
  return new PhysicalPosition(m.x, m.y);
}
function mapPhysicalSize(m) {
  return new PhysicalSize(m.width, m.height);
}
async function open(options = {}) {
  if (typeof options === "object") {
    Object.freeze(options);
  }
  return invokeTauriCommand({
    __tauriModule: "Dialog",
    message: {
      cmd: "openDialog",
      options
    }
  });
}
class FileManager {
  files = [];
  currentFile = null;
  fileToDelete = null;
  fileToRename = null;
  copiedFile = null;
  async init() {
    await this.refreshFileList();
  }
  async uploadFile(filePath, fileName) {
    try {
      const fileInfo = await invoke("upload_file", {
        filePath,
        fileName
      });
      return fileInfo;
    } catch (error) {
      console.error("上传文件失败:", error);
      return null;
    }
  }
  async refreshFileList() {
    try {
      this.files = await invoke("get_file_list");
      this.renderFileList();
    } catch (error) {
      console.error("获取文件列表失败:", error);
    }
  }
  renderFileList() {
    const container = document.getElementById("file-list");
    if (!container) return;
    if (this.files.length === 0) {
      container.innerHTML = `
                <div class="empty-state">
                    <i class="bi bi-folder2-open"></i>
                    <p>暂无文件</p>
                    <p class="text-muted">点击上方按钮上传文件</p>
                </div>
            `;
      return;
    }
    container.innerHTML = this.files.map((file) => `
            <div class="file-item ${this.currentFile?.id === file.id ? "active" : ""}" 
                 data-file-id="${file.id}">
                <i class="bi ${this.getFileIcon(file.file_type)} file-icon"></i>
                <div class="file-info">
                    <div class="file-name" title="${file.display_name}">${file.display_name}</div>
                    <div class="file-size">${this.formatFileSize(file.size)}</div>
                </div>
            </div>
        `).join("");
    container.querySelectorAll(".file-item").forEach((item) => {
      item.addEventListener("click", (e) => {
        const fileId = e.currentTarget.dataset.fileId;
        if (fileId) {
          this.selectFile(fileId);
        }
      });
      item.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        const fileId = e.currentTarget.dataset.fileId;
        if (fileId) {
          this.showContextMenu(fileId, e);
        }
      });
    });
  }
  getFileIcon(fileType) {
    const icons = {
      "pdf": "bi-file-earmark-pdf",
      "word": "bi-file-earmark-word",
      "ppt": "bi-file-earmark-ppt",
      "txt": "bi-file-earmark-text",
      "unknown": "bi-file-earmark"
    };
    return icons[fileType] || icons["unknown"];
  }
  formatFileSize(bytes) {
    if (bytes === 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  }
  async selectFile(fileId) {
    if (this.currentFile?.id === fileId) return;
    const file = this.files.find((f) => f.id === fileId);
    if (!file) return;
    this.currentFile = file;
    this.renderFileList();
    const questionManager2 = getQuestionManager();
    const questionsLoaded = questionManager2?.loadQuestions(file.id);
    const previewManager2 = getPreviewManager();
    if (previewManager2) {
      await previewManager2.loadFile(file);
    }
    await questionsLoaded;
  }
  getCurrentFile() {
    return this.currentFile;
  }
  getFiles() {
    return this.files;
  }
  getFileById(fileId) {
    return this.files.find((f) => f.id === fileId);
  }
  showContextMenu(fileId, event) {
    const file = this.files.find((f) => f.id === fileId);
    if (!file) return;
    this.selectFile(fileId);
    const menu = document.getElementById("context-menu");
    if (menu) {
      menu.style.display = "block";
      menu.style.left = `${event.clientX}px`;
      menu.style.top = `${event.clientY}px`;
      menu.dataset.fileId = fileId;
    }
  }
  // 复制文件
  async copyFile(fileId) {
    const file = this.files.find((f) => f.id === fileId);
    if (file) {
      this.copiedFile = file;
    }
  }
  // 粘贴文件
  async pasteFile() {
    if (!this.copiedFile) return;
    try {
      await invoke("copy_file", { fileId: this.copiedFile.id });
      await this.refreshFileList();
    } catch (error) {
      console.error("粘贴文件失败:", error);
    }
  }
  // 显示删除确认
  showDeleteConfirm(fileId) {
    this.fileToDelete = fileId;
    const modal = document.getElementById("delete-confirm-modal");
    if (modal) {
      modal.style.display = "flex";
    }
  }
  // 隐藏删除确认
  hideDeleteConfirm() {
    this.fileToDelete = null;
    const modal = document.getElementById("delete-confirm-modal");
    if (modal) {
      modal.style.display = "none";
    }
  }
  // 确认删除
  async confirmDelete() {
    if (!this.fileToDelete) return;
    const fileId = this.fileToDelete;
    try {
      await invoke("delete_file", { fileId });
      if (this.currentFile?.id === fileId) {
        this.currentFile = null;
        const cleanup = getPreviewManager()?.clearFile();
        getQuestionManager()?.clearFile();
        await cleanup?.catch((error) => console.error("释放预览资源失败:", error));
      }
      await this.refreshFileList();
    } catch (error) {
      console.error("删除文件失败:", error);
    }
    this.hideDeleteConfirm();
  }
  // 显示重命名对话框
  showRenameDialog(fileId) {
    this.fileToRename = fileId;
    const file = this.files.find((f) => f.id === fileId);
    if (!file) return;
    const modal = document.getElementById("rename-modal");
    const input = document.getElementById("input-new-name");
    if (modal && input) {
      input.value = file.display_name;
      modal.style.display = "flex";
      input.focus();
      input.select();
    }
  }
  // 隐藏重命名对话框
  hideRenameDialog() {
    this.fileToRename = null;
    const modal = document.getElementById("rename-modal");
    if (modal) {
      modal.style.display = "none";
    }
  }
  // 确认重命名
  async confirmRename() {
    if (!this.fileToRename) return;
    const input = document.getElementById("input-new-name");
    const newName = input?.value?.trim();
    if (!newName) {
      this.hideRenameDialog();
      return;
    }
    try {
      await invoke("rename_file", {
        fileId: this.fileToRename,
        newName
      });
      await this.refreshFileList();
    } catch (error) {
      console.error("重命名失败:", error);
    }
    this.hideRenameDialog();
  }
}
class PDFPreview {
  fileId = null;
  documentPromise = null;
  loadingTask = null;
  renderTask = null;
  rangeController = null;
  rangeFailure = null;
  documentRevision = 0;
  revision = 0;
  markRegion(container, region) {
    const canvas = container?.querySelector("#pdf-canvas");
    const context = canvas?.getContext("2d");
    if (!container || !canvas || !context || !Array.isArray(region) || region.length !== 4) return false;
    const [left, top, right, bottom] = region;
    if (!region.every((value) => Number.isFinite(value) && value >= 0 && value <= 1) || left >= right || top >= bottom) return false;
    const x = left * canvas.width, y = top * canvas.height;
    const width = (right - left) * canvas.width, height = (bottom - top) * canvas.height;
    context.save();
    context.fillStyle = "rgba(255, 207, 65, 0.38)";
    context.strokeStyle = "#a56200";
    context.lineWidth = 2;
    context.fillRect(x, y, width, height);
    context.strokeRect(x, y, width, height);
    context.restore();
    const rect = canvas.getBoundingClientRect();
    container.scrollTop += rect.top - container.getBoundingClientRect().top + (top + bottom) / 2 * rect.height - container.clientHeight / 2;
    return true;
  }
  cancelRender() {
    this.revision++;
    this.renderTask?.cancel();
    this.renderTask = null;
  }
  async destroy() {
    this.cancelRender();
    this.documentRevision++;
    this.rangeController?.abort();
    this.rangeController = null;
    this.fileId = null;
    this.documentPromise = null;
    const task = this.loadingTask;
    this.loadingTask = null;
    if (task) await task.destroy();
  }
  async render(container, fileId, size, pageNumber, onPagesLoaded) {
    this.cancelRender();
    const revision = this.revision;
    try {
      if (this.fileId !== fileId) {
        const documentRevision = ++this.documentRevision;
        this.rangeController?.abort();
        const previousTask = this.loadingTask;
        this.loadingTask = null;
        this.fileId = fileId;
        this.documentPromise = (async () => {
          if (previousTask) await previousTask.destroy();
          const path = await invoke("get_pdf_preview_path", { fileId });
          if (this.documentRevision !== documentRevision) return null;
          if (typeof pdfjsLib === "undefined") throw new Error("PDF.js 库未加载");
          const controller = new AbortController();
          this.rangeController = controller;
          let rejectRange;
          const rangeFailure = new Promise((_, reject) => {
            rejectRange = reject;
          });
          this.rangeFailure = rangeFailure;
          const range = new pdfjsLib.PDFDataRangeTransport(size, new Uint8Array(0));
          range.requestDataRange = (begin, end) => {
            void (async () => {
              const data = new Uint8Array(end - begin);
              const maxRangeSize = 1e3 * 1024;
              for (let offset = begin; offset < end; offset += maxRangeSize) {
                const rangeEnd = Math.min(offset + maxRangeSize, end);
                const response = await fetch(convertFileSrc(path), {
                  headers: { Range: `bytes=${offset}-${rangeEnd - 1}` },
                  signal: controller.signal
                });
                if (response.status !== 206) throw new Error(`读取 PDF 分块失败 (${response.status})`);
                const chunk = new Uint8Array(await response.arrayBuffer());
                if (chunk.length !== rangeEnd - offset) throw new Error("PDF 文件大小已变化，请重新导入");
                data.set(chunk, offset - begin);
              }
              if (!controller.signal.aborted) range.onDataRange(begin, data);
            })().catch((error) => {
              if (!controller.signal.aborted) rejectRange(error);
            });
          };
          range.abort = () => controller.abort();
          const task2 = pdfjsLib.getDocument({
            range,
            rangeChunkSize: 64 * 1024,
            disableAutoFetch: true,
            disableStream: true
          });
          this.loadingTask = task2;
          return Promise.race([task2.promise, rangeFailure]);
        })();
      }
      const pdf = await this.documentPromise;
      if (revision !== this.revision || !pdf) return;
      onPagesLoaded(pdf.numPages);
      const page = await Promise.race([pdf.getPage(pageNumber), this.rangeFailure]);
      if (revision !== this.revision) return;
      const viewport = page.getViewport({ scale: 1.5 });
      const canvas = document.createElement("canvas");
      canvas.id = "pdf-canvas";
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("无法创建 PDF 画布");
      const wrapper = document.createElement("div");
      wrapper.className = "pdf-container";
      wrapper.append(canvas);
      container.replaceChildren(wrapper);
      const task = page.render({ canvasContext: context, viewport });
      this.renderTask = task;
      await Promise.race([task.promise, this.rangeFailure]);
      if (revision === this.revision) {
        this.renderTask = null;
        page.cleanup();
      }
    } catch (error) {
      if (revision !== this.revision) return;
      await this.destroy();
      throw error;
    }
  }
}
function loadMarkdownFigures(container, fileId, pageNumber) {
  for (const image of container.querySelectorAll?.('img[src^="images/"], img[src^="imgs/"]') ?? []) {
    const relative = image.getAttribute("src");
    if (!relative) continue;
    image.removeAttribute("src");
    image.loading = "lazy";
    image.addEventListener("error", () => {
      image.alt = "图片加载失败";
    }, { once: true });
    void Promise.resolve().then(() => invoke("get_markdown_image_path", {
      fileId,
      pageNumber,
      relative: decodeURIComponent(relative)
    })).then((path) => {
      if (image.isConnected) image.src = convertFileSrc(path);
    }).catch(() => {
      image.alt = "图片缓存不可用";
    });
  }
}
/*! @license DOMPurify 3.5.0 | (c) Cure53 and other contributors | Released under the Apache license 2.0 and Mozilla Public License 2.0 | github.com/cure53/DOMPurify/blob/3.5.0/LICENSE */
function _arrayLikeToArray(r, a) {
  (null == a || a > r.length) && (a = r.length);
  for (var e = 0, n = Array(a); e < a; e++) n[e] = r[e];
  return n;
}
function _arrayWithHoles(r) {
  if (Array.isArray(r)) return r;
}
function _iterableToArrayLimit(r, l) {
  var t = null == r ? null : "undefined" != typeof Symbol && r[Symbol.iterator] || r["@@iterator"];
  if (null != t) {
    var e, n, i, u, a = [], f = true, o = false;
    try {
      if (i = (t = t.call(r)).next, 0 === l) ;
      else for (; !(f = (e = i.call(t)).done) && (a.push(e.value), a.length !== l); f = true) ;
    } catch (r2) {
      o = true, n = r2;
    } finally {
      try {
        if (!f && null != t.return && (u = t.return(), Object(u) !== u)) return;
      } finally {
        if (o) throw n;
      }
    }
    return a;
  }
}
function _nonIterableRest() {
  throw new TypeError("Invalid attempt to destructure non-iterable instance.\nIn order to be iterable, non-array objects must have a [Symbol.iterator]() method.");
}
/*! regenerator-runtime -- Copyright (c) 2014-present, Facebook, Inc. -- license (MIT): https://github.com/babel/babel/blob/main/packages/babel-helpers/LICENSE */
function _slicedToArray(r, e) {
  return _arrayWithHoles(r) || _iterableToArrayLimit(r, e) || _unsupportedIterableToArray(r, e) || _nonIterableRest();
}
function _unsupportedIterableToArray(r, a) {
  if (r) {
    if ("string" == typeof r) return _arrayLikeToArray(r, a);
    var t = {}.toString.call(r).slice(8, -1);
    return "Object" === t && r.constructor && (t = r.constructor.name), "Map" === t || "Set" === t ? Array.from(r) : "Arguments" === t || /^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(t) ? _arrayLikeToArray(r, a) : void 0;
  }
}
const entries = Object.entries;
const objectKeys = Object.keys;
const setPrototypeOf = Object.setPrototypeOf;
const isFrozen = Object.isFrozen;
const getPrototypeOf = Object.getPrototypeOf;
const getOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
let freeze = Object.freeze;
let seal = Object.seal;
let create = Object.create;
let _ref = typeof Reflect !== "undefined" && Reflect;
let apply = _ref.apply;
let construct = _ref.construct;
if (!freeze) freeze = function freeze2(x) {
  return x;
};
if (!seal) seal = function seal2(x) {
  return x;
};
if (!apply) apply = function apply2(func, thisArg) {
  for (var _len = arguments.length, args = new Array(_len > 2 ? _len - 2 : 0), _key = 2; _key < _len; _key++) args[_key - 2] = arguments[_key];
  return func.apply(thisArg, args);
};
if (!construct) construct = function construct2(Func) {
  for (var _len2 = arguments.length, args = new Array(_len2 > 1 ? _len2 - 1 : 0), _key2 = 1; _key2 < _len2; _key2++) args[_key2 - 1] = arguments[_key2];
  return new Func(...args);
};
const arrayForEach = unapply(Array.prototype.forEach);
const arrayLastIndexOf = unapply(Array.prototype.lastIndexOf);
const arrayPop = unapply(Array.prototype.pop);
const arrayPush = unapply(Array.prototype.push);
const arraySlice = unapply(Array.prototype.slice);
const arraySplice = unapply(Array.prototype.splice);
const arrayIsArray = Array.isArray;
const setCreate = unconstruct(Set);
const setAdd = unapply(Set.prototype.add);
const setHas = unapply(Set.prototype.has);
const setDelete = unapply(Set.prototype.delete);
const mapCreate = unconstruct(Map);
const mapGet = unapply(Map.prototype.get);
const mapSet = unapply(Map.prototype.set);
const stringToLowerCase = unapply(String.prototype.toLowerCase);
const stringToString = unapply(String.prototype.toString);
const stringMatch = unapply(String.prototype.match);
const stringReplace = unapply(String.prototype.replace);
const stringIndexOf = unapply(String.prototype.indexOf);
const stringTrim = unapply(String.prototype.trim);
const numberToString = unapply(Number.prototype.toString);
const booleanToString = unapply(Boolean.prototype.toString);
const bigintToString = typeof BigInt === "undefined" ? null : unapply(BigInt.prototype.toString);
const symbolToString = typeof Symbol === "undefined" ? null : unapply(Symbol.prototype.toString);
const objectHasOwnProperty = unapply(Object.prototype.hasOwnProperty);
const objectToString = unapply(Object.prototype.toString);
const regExpTestRaw = RegExp.prototype.test;
const regExpTest = function regExpTest2(regExp, value) {
  if (regExp instanceof RegExp) regExp.lastIndex = 0;
  return apply(regExpTestRaw, regExp, [value]);
};
const typeErrorCreate = unconstruct(TypeError);
function unapply(func) {
  return function(thisArg) {
    for (var _len3 = arguments.length, args = new Array(_len3 > 1 ? _len3 - 1 : 0), _key3 = 1; _key3 < _len3; _key3++) args[_key3 - 1] = arguments[_key3];
    return apply(func, thisArg, args);
  };
}
function unconstruct(Func) {
  return function() {
    for (var _len4 = arguments.length, args = new Array(_len4), _key4 = 0; _key4 < _len4; _key4++) args[_key4] = arguments[_key4];
    return construct(Func, args);
  };
}
function addToSet(set, array) {
  let transformCaseFunc = arguments.length > 2 && arguments[2] !== void 0 ? arguments[2] : stringToLowerCase;
  if (setPrototypeOf) setPrototypeOf(set, null);
  if (!arrayIsArray(array)) return set;
  let l = array.length;
  while (l--) {
    let element = array[l];
    if (typeof element === "string") {
      const lcElement = transformCaseFunc(element);
      if (lcElement !== element) {
        if (!isFrozen(array)) array[l] = lcElement;
        element = lcElement;
      }
    }
    set[element] = true;
  }
  return set;
}
function cleanArray(array) {
  for (let index = 0; index < array.length; index++) if (!objectHasOwnProperty(array, index)) array[index] = null;
  return array;
}
function clone(object) {
  const newObject = create(null);
  for (const _ref2 of entries(object)) {
    var _ref3 = _slicedToArray(_ref2, 2);
    const property = _ref3[0];
    const value = _ref3[1];
    if (objectHasOwnProperty(object, property)) {
      if (arrayIsArray(value)) newObject[property] = cleanArray(value);
      else if (value && typeof value === "object" && value.constructor === Object) newObject[property] = clone(value);
      else newObject[property] = value;
    }
  }
  return newObject;
}
function cloneSet(set) {
  const newSet = create(null);
  const keys = objectKeys(set);
  let l = keys.length;
  while (l--) newSet[keys[l]] = set[keys[l]];
  return newSet;
}
function stringifyValue(value) {
  switch (typeof value) {
    case "string":
      return value;
    case "number":
      return numberToString(value);
    case "boolean":
      return booleanToString(value);
    case "bigint":
      return bigintToString ? bigintToString(value) : "0";
    case "symbol":
      return symbolToString ? symbolToString(value) : "Symbol()";
    case "undefined":
      return objectToString(value);
    case "function":
    case "object": {
      if (value === null) return objectToString(value);
      const valueAsRecord = value;
      const valueToString = lookupGetter(valueAsRecord, "toString");
      if (typeof valueToString === "function") {
        const stringified = valueToString(valueAsRecord);
        return typeof stringified === "string" ? stringified : objectToString(stringified);
      }
      return objectToString(value);
    }
    default:
      return objectToString(value);
  }
}
function lookupGetter(object, prop) {
  while (object !== null) {
    const desc = getOwnPropertyDescriptor(object, prop);
    if (desc) {
      if (desc.get) return unapply(desc.get);
      if (typeof desc.value === "function") return unapply(desc.value);
    }
    object = getPrototypeOf(object);
  }
  function fallbackValue() {
    return null;
  }
  return fallbackValue;
}
function lookupAccessor(object, prop) {
  while (object !== null) {
    const desc = getOwnPropertyDescriptor(object, prop);
    if (desc) return desc.get ? unapply(desc.get) : null;
    object = getPrototypeOf(object);
  }
  return null;
}
function isRegex(value) {
  if (!value) return false;
  try {
    regExpTest(value, "");
    return true;
  } catch (_unused) {
    return false;
  }
}
const html$1 = freeze([
  "a",
  "abbr",
  "acronym",
  "address",
  "area",
  "article",
  "aside",
  "audio",
  "b",
  "bdi",
  "bdo",
  "big",
  "blink",
  "blockquote",
  "body",
  "br",
  "button",
  "canvas",
  "caption",
  "center",
  "cite",
  "code",
  "col",
  "colgroup",
  "content",
  "data",
  "datalist",
  "dd",
  "decorator",
  "del",
  "details",
  "dfn",
  "dialog",
  "dir",
  "div",
  "dl",
  "dt",
  "element",
  "em",
  "fieldset",
  "figcaption",
  "figure",
  "font",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "head",
  "header",
  "hgroup",
  "hr",
  "html",
  "i",
  "img",
  "input",
  "ins",
  "kbd",
  "label",
  "legend",
  "li",
  "main",
  "map",
  "mark",
  "marquee",
  "menu",
  "menuitem",
  "meter",
  "nav",
  "nobr",
  "ol",
  "optgroup",
  "option",
  "output",
  "p",
  "picture",
  "pre",
  "progress",
  "q",
  "rp",
  "rt",
  "ruby",
  "s",
  "samp",
  "search",
  "section",
  "select",
  "shadow",
  "slot",
  "small",
  "source",
  "spacer",
  "span",
  "strike",
  "strong",
  "style",
  "sub",
  "summary",
  "sup",
  "table",
  "tbody",
  "td",
  "template",
  "textarea",
  "tfoot",
  "th",
  "thead",
  "time",
  "tr",
  "track",
  "tt",
  "u",
  "ul",
  "var",
  "video",
  "wbr"
]);
const svg$1 = freeze([
  "svg",
  "a",
  "altglyph",
  "altglyphdef",
  "altglyphitem",
  "animatecolor",
  "animatemotion",
  "animatetransform",
  "circle",
  "clippath",
  "defs",
  "desc",
  "ellipse",
  "filter",
  "font",
  "g",
  "glyph",
  "glyphref",
  "hkern",
  "image",
  "line",
  "lineargradient",
  "marker",
  "mask",
  "metadata",
  "mpath",
  "path",
  "pattern",
  "polygon",
  "polyline",
  "radialgradient",
  "rect",
  "stop",
  "style",
  "switch",
  "symbol",
  "text",
  "textpath",
  "title",
  "tref",
  "tspan",
  "view",
  "vkern"
]);
const svgFilters = freeze([
  "feBlend",
  "feColorMatrix",
  "feComponentTransfer",
  "feComposite",
  "feConvolveMatrix",
  "feDiffuseLighting",
  "feDisplacementMap",
  "feDistantLight",
  "feDropShadow",
  "feFlood",
  "feFuncA",
  "feFuncB",
  "feFuncG",
  "feFuncR",
  "feGaussianBlur",
  "feImage",
  "feMerge",
  "feMergeNode",
  "feMorphology",
  "feOffset",
  "fePointLight",
  "feSpecularLighting",
  "feSpotLight",
  "feTile",
  "feTurbulence"
]);
const svgDisallowed = freeze([
  "animate",
  "color-profile",
  "cursor",
  "discard",
  "font-face",
  "font-face-format",
  "font-face-name",
  "font-face-src",
  "font-face-uri",
  "foreignobject",
  "hatch",
  "hatchpath",
  "mesh",
  "meshgradient",
  "meshpatch",
  "meshrow",
  "missing-glyph",
  "script",
  "set",
  "solidcolor",
  "unknown",
  "use"
]);
const mathMl$1 = freeze([
  "math",
  "menclose",
  "merror",
  "mfenced",
  "mfrac",
  "mglyph",
  "mi",
  "mlabeledtr",
  "mmultiscripts",
  "mn",
  "mo",
  "mover",
  "mpadded",
  "mphantom",
  "mroot",
  "mrow",
  "ms",
  "mspace",
  "msqrt",
  "mstyle",
  "msub",
  "msup",
  "msubsup",
  "mtable",
  "mtd",
  "mtext",
  "mtr",
  "munder",
  "munderover",
  "mprescripts"
]);
const mathMlDisallowed = freeze([
  "maction",
  "maligngroup",
  "malignmark",
  "mlongdiv",
  "mscarries",
  "mscarry",
  "msgroup",
  "mstack",
  "msline",
  "msrow",
  "semantics",
  "annotation",
  "annotation-xml",
  "mprescripts",
  "none"
]);
const text = freeze(["#text"]);
const html = freeze([
  "accept",
  "action",
  "align",
  "alt",
  "autocapitalize",
  "autocomplete",
  "autopictureinpicture",
  "autoplay",
  "background",
  "bgcolor",
  "border",
  "capture",
  "cellpadding",
  "cellspacing",
  "checked",
  "cite",
  "class",
  "clear",
  "color",
  "cols",
  "colspan",
  "command",
  "commandfor",
  "controls",
  "controlslist",
  "coords",
  "crossorigin",
  "datetime",
  "decoding",
  "default",
  "dir",
  "disabled",
  "disablepictureinpicture",
  "disableremoteplayback",
  "download",
  "draggable",
  "enctype",
  "enterkeyhint",
  "exportparts",
  "face",
  "for",
  "headers",
  "height",
  "hidden",
  "high",
  "href",
  "hreflang",
  "id",
  "inert",
  "inputmode",
  "integrity",
  "ismap",
  "kind",
  "label",
  "lang",
  "list",
  "loading",
  "loop",
  "low",
  "max",
  "maxlength",
  "media",
  "method",
  "min",
  "minlength",
  "multiple",
  "muted",
  "name",
  "nonce",
  "noshade",
  "novalidate",
  "nowrap",
  "open",
  "optimum",
  "part",
  "pattern",
  "placeholder",
  "playsinline",
  "popover",
  "popovertarget",
  "popovertargetaction",
  "poster",
  "preload",
  "pubdate",
  "radiogroup",
  "readonly",
  "rel",
  "required",
  "rev",
  "reversed",
  "role",
  "rows",
  "rowspan",
  "spellcheck",
  "scope",
  "selected",
  "shape",
  "size",
  "sizes",
  "slot",
  "span",
  "srclang",
  "start",
  "src",
  "srcset",
  "step",
  "style",
  "summary",
  "tabindex",
  "title",
  "translate",
  "type",
  "usemap",
  "valign",
  "value",
  "width",
  "wrap",
  "xmlns"
]);
const svg = freeze([
  "accent-height",
  "accumulate",
  "additive",
  "alignment-baseline",
  "amplitude",
  "ascent",
  "attributename",
  "attributetype",
  "azimuth",
  "basefrequency",
  "baseline-shift",
  "begin",
  "bias",
  "by",
  "class",
  "clip",
  "clippathunits",
  "clip-path",
  "clip-rule",
  "color",
  "color-interpolation",
  "color-interpolation-filters",
  "color-profile",
  "color-rendering",
  "cx",
  "cy",
  "d",
  "dx",
  "dy",
  "diffuseconstant",
  "direction",
  "display",
  "divisor",
  "dominant-baseline",
  "dur",
  "edgemode",
  "elevation",
  "end",
  "exponent",
  "fill",
  "fill-opacity",
  "fill-rule",
  "filter",
  "filterunits",
  "flood-color",
  "flood-opacity",
  "font-family",
  "font-size",
  "font-size-adjust",
  "font-stretch",
  "font-style",
  "font-variant",
  "font-weight",
  "fx",
  "fy",
  "g1",
  "g2",
  "glyph-name",
  "glyphref",
  "gradientunits",
  "gradienttransform",
  "height",
  "href",
  "id",
  "image-rendering",
  "in",
  "in2",
  "intercept",
  "k",
  "k1",
  "k2",
  "k3",
  "k4",
  "kerning",
  "keypoints",
  "keysplines",
  "keytimes",
  "lang",
  "lengthadjust",
  "letter-spacing",
  "kernelmatrix",
  "kernelunitlength",
  "lighting-color",
  "local",
  "marker-end",
  "marker-mid",
  "marker-start",
  "markerheight",
  "markerunits",
  "markerwidth",
  "maskcontentunits",
  "maskunits",
  "max",
  "mask",
  "mask-type",
  "media",
  "method",
  "mode",
  "min",
  "name",
  "numoctaves",
  "offset",
  "operator",
  "opacity",
  "order",
  "orient",
  "orientation",
  "origin",
  "overflow",
  "paint-order",
  "path",
  "pathlength",
  "patterncontentunits",
  "patterntransform",
  "patternunits",
  "pointer-events",
  "points",
  "preservealpha",
  "preserveaspectratio",
  "primitiveunits",
  "r",
  "rx",
  "ry",
  "radius",
  "refx",
  "refy",
  "repeatcount",
  "repeatdur",
  "restart",
  "result",
  "rotate",
  "scale",
  "seed",
  "shape-rendering",
  "slope",
  "specularconstant",
  "specularexponent",
  "spreadmethod",
  "startoffset",
  "stddeviation",
  "stitchtiles",
  "stop-color",
  "stop-opacity",
  "stroke-dasharray",
  "stroke-dashoffset",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-miterlimit",
  "stroke-opacity",
  "stroke",
  "stroke-width",
  "style",
  "surfacescale",
  "systemlanguage",
  "tabindex",
  "tablevalues",
  "targetx",
  "targety",
  "transform",
  "transform-origin",
  "text-anchor",
  "text-decoration",
  "text-orientation",
  "text-rendering",
  "textlength",
  "type",
  "u1",
  "u2",
  "unicode",
  "values",
  "vector-effect",
  "viewbox",
  "visibility",
  "version",
  "vert-adv-y",
  "vert-origin-x",
  "vert-origin-y",
  "width",
  "word-spacing",
  "wrap",
  "writing-mode",
  "xchannelselector",
  "ychannelselector",
  "x",
  "x1",
  "x2",
  "xmlns",
  "y",
  "y1",
  "y2",
  "z",
  "zoomandpan"
]);
const mathMl = freeze([
  "accent",
  "accentunder",
  "align",
  "bevelled",
  "close",
  "columnalign",
  "columnlines",
  "columnspacing",
  "columnspan",
  "denomalign",
  "depth",
  "dir",
  "display",
  "displaystyle",
  "encoding",
  "fence",
  "frame",
  "height",
  "href",
  "id",
  "largeop",
  "length",
  "linethickness",
  "lquote",
  "lspace",
  "mathbackground",
  "mathcolor",
  "mathsize",
  "mathvariant",
  "maxsize",
  "minsize",
  "movablelimits",
  "notation",
  "numalign",
  "open",
  "rowalign",
  "rowlines",
  "rowspacing",
  "rowspan",
  "rspace",
  "rquote",
  "scriptlevel",
  "scriptminsize",
  "scriptsizemultiplier",
  "selection",
  "separator",
  "separators",
  "stretchy",
  "subscriptshift",
  "supscriptshift",
  "symmetric",
  "voffset",
  "width",
  "xmlns"
]);
const xml = freeze([
  "xlink:href",
  "xml:id",
  "xlink:title",
  "xml:space",
  "xmlns:xlink"
]);
const MUSTACHE_EXPR = seal(/{{[\w\W]*|^[\w\W]*}}/g);
const ERB_EXPR = seal(/<%[\w\W]*|^[\w\W]*%>/g);
const TMPLIT_EXPR = seal(/\${[\w\W]*/g);
const TMPL_MARKER = seal(/{{|}}|\${|<%|%>/);
const NON_WHITESPACE = seal(/[^\t\n\f\r ]/);
const NUL = seal(/\u0000/g);
const DATA_ATTR = seal(/^data-[\-\w.\u00B7-\uFFFF]+$/);
const ARIA_ATTR = seal(/^aria-[\-\w]+$/);
const IS_ALLOWED_URI = seal(/^(?:(?:(?:f|ht)tps?|mailto|tel|callto|sms|cid|xmpp|matrix):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i);
const IS_SCRIPT_OR_DATA = seal(/^(?:\w+script|data):/i);
const ATTR_WHITESPACE = seal(/[\u0000-\u0020\u00A0\u1680\u180E\u2000-\u2029\u205F\u3000]/g);
const DOCTYPE_NAME = seal(/^html$/i);
const CUSTOM_ELEMENT = seal(/^[a-z][.\w]*(-[.\w]+)+$/i);
const ELEMENT_MARKUP_PROBE = seal(/<[/\w!]/g);
const COMMENT_MARKUP_PROBE = seal(/<[/\w]/g);
const COMMENT_UNSAFE = seal(/<[/\w]|^-?>|--!?>|<!-$/g);
const FALLBACK_TAG_CLOSE = seal(/<\/no(script|embed|frames)/i);
const SELF_CLOSING_TAG = seal(/\/>/i);
const ATTR_VALUE_BREAKOUT = seal(/((--!?|])>)|<\/(style|script|title|xmp|textarea|noscript|iframe|noembed|noframes)/i);
const LEADING_WHITESPACE = seal(/^[\r\n\t ]+/);
const NODE_TYPE = {
  element: 1,
  text: 3,
  processingInstruction: 7,
  comment: 8,
  document: 9,
  documentFragment: 11
};
const LITERAL_TEXT_ELEMENTS = freeze(addToSet({}, [
  "style",
  "script",
  "xmp",
  "iframe",
  "noembed",
  "noframes",
  "plaintext",
  "noscript"
]));
const ESCAPABLE_TEXT_ELEMENTS = freeze(addToSet({}, ["textarea", "title"]));
const VOID_ELEMENTS = freeze(addToSet({}, [
  "area",
  "base",
  "basefont",
  "bgsound",
  "br",
  "col",
  "embed",
  "frame",
  "hr",
  "img",
  "input",
  "keygen",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr"
]));
const getGlobal = function getGlobal2() {
  return typeof window === "undefined" ? null : window;
};
const _createTrustedTypesPolicy = function _createTrustedTypesPolicy2(trustedTypes, purifyHostElement) {
  if (typeof trustedTypes !== "object" || typeof trustedTypes.createPolicy !== "function") return null;
  let suffix = null;
  const ATTR_NAME = "data-tt-policy-suffix";
  if (purifyHostElement && purifyHostElement.hasAttribute(ATTR_NAME)) suffix = purifyHostElement.getAttribute(ATTR_NAME);
  const policyName = "dompurify" + (suffix ? "#" + suffix : "");
  try {
    return trustedTypes.createPolicy(policyName, {
      createHTML(html2) {
        return html2;
      },
      createScriptURL(scriptUrl) {
        return scriptUrl;
      }
    });
  } catch (_) {
    console.warn("TrustedTypes policy " + policyName + " could not be created.");
    return null;
  }
};
const _createHooksMap = function _createHooksMap2() {
  return {
    afterSanitizeAttributes: [],
    afterSanitizeElements: [],
    afterSanitizeShadowDOM: [],
    beforeSanitizeAttributes: [],
    beforeSanitizeElements: [],
    beforeSanitizeShadowDOM: [],
    uponSanitizeAttribute: [],
    uponSanitizeElement: [],
    uponSanitizeShadowNode: []
  };
};
const _resolveSetOption = function _resolveSetOption2(cfg, key, fallback, options) {
  return objectHasOwnProperty(cfg, key) && arrayIsArray(cfg[key]) ? addToSet(options.base ? cloneSet(options.base) : {}, cfg[key], options.transform) : fallback;
};
const _resolveObjectOption = function _resolveObjectOption2(cfg, key, fallback) {
  const value = objectHasOwnProperty(cfg, key) ? cfg[key] : void 0;
  return value && typeof value === "object" ? clone(value) : fallback;
};
function createDOMPurify() {
  let window2 = arguments.length > 0 && arguments[0] !== void 0 ? arguments[0] : getGlobal();
  const DOMPurify = (root) => createDOMPurify(root);
  DOMPurify.version = "3.5.0";
  DOMPurify.removed = [];
  if (!window2 || !window2.document || window2.document.nodeType !== NODE_TYPE.document || !window2.Element) {
    DOMPurify.isSupported = false;
    return DOMPurify;
  }
  let document2 = window2.document;
  const originalDocument = document2;
  const currentScript = originalDocument.currentScript;
  const HTMLTemplateElement = window2.HTMLTemplateElement, Node2 = window2.Node, Element2 = window2.Element, NodeFilter2 = window2.NodeFilter, DOMParser = window2.DOMParser, trustedTypes = window2.trustedTypes;
  const ElementPrototype = Element2.prototype;
  const cloneNode = lookupGetter(ElementPrototype, "cloneNode");
  const remove = lookupGetter(ElementPrototype, "remove");
  const removeChild = lookupGetter(ElementPrototype, "removeChild");
  const removeAttributeNode = lookupGetter(ElementPrototype, "removeAttributeNode");
  const getNextSibling = lookupGetter(ElementPrototype, "nextSibling");
  const getChildNodes = lookupGetter(ElementPrototype, "childNodes");
  const getParentNode = lookupGetter(ElementPrototype, "parentNode");
  const getShadowRoot = lookupGetter(ElementPrototype, "shadowRoot");
  const getAttributes = lookupGetter(ElementPrototype, "attributes");
  const getNodeType = Node2 && Node2.prototype ? lookupGetter(Node2.prototype, "nodeType") : null;
  const getNodeName = Node2 && Node2.prototype ? lookupGetter(Node2.prototype, "nodeName") : null;
  const getOwnerDocument = Node2 && Node2.prototype ? lookupGetter(Node2.prototype, "ownerDocument") : null;
  const _readNodeType = function _readNodeType2(node) {
    return getNodeType ? getNodeType(node) : node.nodeType;
  };
  const _readNodeName = function _readNodeName2(node) {
    return getNodeName ? getNodeName(node) : node.nodeName;
  };
  const getNamespaceURI = lookupAccessor(ElementPrototype, "namespaceURI");
  const _readNamespaceURI = function _readNamespaceURI2(element) {
    return getNamespaceURI ? getNamespaceURI(element) : element.namespaceURI;
  };
  const _readAttributes = function _readAttributes2(node) {
    return _readNodeType(node) === NODE_TYPE.element ? getAttributes(node) : null;
  };
  if (typeof HTMLTemplateElement === "function") {
    const template = document2.createElement("template");
    if (template.content && template.content.ownerDocument) document2 = template.content.ownerDocument;
  }
  let trustedTypesPolicy;
  let emptyHTML = "";
  let defaultTrustedTypesPolicy;
  let defaultTrustedTypesPolicyResolved = false;
  let IN_TRUSTED_TYPES_POLICY = 0;
  const _assertNotInTrustedTypesPolicy = function _assertNotInTrustedTypesPolicy2() {
    if (IN_TRUSTED_TYPES_POLICY > 0) throw typeErrorCreate('A configured TRUSTED_TYPES_POLICY callback (createHTML or createScriptURL) must not call DOMPurify.sanitize, as that causes infinite recursion. Do not pass a policy whose callbacks wrap DOMPurify as TRUSTED_TYPES_POLICY; see the "DOMPurify and Trusted Types" section of the README.');
  };
  const _createTrustedHTML = function _createTrustedHTML2(html2) {
    _assertNotInTrustedTypesPolicy();
    IN_TRUSTED_TYPES_POLICY++;
    try {
      return trustedTypesPolicy.createHTML(html2);
    } finally {
      IN_TRUSTED_TYPES_POLICY--;
    }
  };
  const _signOutput = function _signOutput2(html2) {
    return trustedTypesPolicy && RETURN_TRUSTED_TYPE ? _createTrustedHTML(html2) : html2;
  };
  const _createTrustedScriptURL = function _createTrustedScriptURL2(scriptUrl) {
    _assertNotInTrustedTypesPolicy();
    IN_TRUSTED_TYPES_POLICY++;
    try {
      return trustedTypesPolicy.createScriptURL(scriptUrl);
    } finally {
      IN_TRUSTED_TYPES_POLICY--;
    }
  };
  const _getDefaultTrustedTypesPolicy = function _getDefaultTrustedTypesPolicy2() {
    if (!defaultTrustedTypesPolicyResolved) {
      defaultTrustedTypesPolicy = _createTrustedTypesPolicy(trustedTypes, currentScript);
      defaultTrustedTypesPolicyResolved = true;
    }
    return defaultTrustedTypesPolicy;
  };
  const _document = document2, implementation = _document.implementation, createNodeIterator = _document.createNodeIterator, createDocumentFragment = _document.createDocumentFragment, getElementsByTagName = _document.getElementsByTagName;
  const importNode = originalDocument.importNode;
  let hooks = _createHooksMap();
  DOMPurify.isSupported = typeof entries === "function" && typeof getParentNode === "function" && implementation && implementation.createHTMLDocument !== void 0;
  const MUSTACHE_EXPR$1 = MUSTACHE_EXPR, ERB_EXPR$1 = ERB_EXPR, TMPLIT_EXPR$1 = TMPLIT_EXPR, DATA_ATTR$1 = DATA_ATTR, ARIA_ATTR$1 = ARIA_ATTR, IS_SCRIPT_OR_DATA$1 = IS_SCRIPT_OR_DATA, ATTR_WHITESPACE$1 = ATTR_WHITESPACE, CUSTOM_ELEMENT$1 = CUSTOM_ELEMENT;
  let IS_ALLOWED_URI$1 = IS_ALLOWED_URI;
  let ALLOWED_TAGS = null;
  const DEFAULT_ALLOWED_TAGS = addToSet({}, [
    ...html$1,
    ...svg$1,
    ...svgFilters,
    ...mathMl$1,
    ...text
  ]);
  let ALLOWED_ATTR = null;
  const DEFAULT_ALLOWED_ATTR = addToSet({}, [
    ...html,
    ...svg,
    ...mathMl,
    ...xml
  ]);
  let CUSTOM_ELEMENT_HANDLING = null;
  let FORBID_TAGS = null;
  let FORBID_ATTR = null;
  const EXTRA_ELEMENT_HANDLING = Object.seal(create(null, {
    tagCheck: {
      writable: true,
      configurable: false,
      enumerable: true,
      value: null
    },
    attributeCheck: {
      writable: true,
      configurable: false,
      enumerable: true,
      value: null
    }
  }));
  let ALLOW_ARIA_ATTR = true;
  let ALLOW_DATA_ATTR = true;
  let ALLOW_UNKNOWN_PROTOCOLS = false;
  let ALLOW_SELF_CLOSE_IN_ATTR = true;
  let SAFE_FOR_TEMPLATES = false;
  let SAFE_FOR_XML = true;
  let WHOLE_DOCUMENT = false;
  let SET_CONFIG = false;
  let SET_CONFIG_ALLOWED_TAGS = null;
  let SET_CONFIG_ALLOWED_ATTR = null;
  let FORCE_BODY = false;
  let RETURN_DOM = false;
  let RETURN_DOM_FRAGMENT = false;
  let RETURN_TRUSTED_TYPE = false;
  let SANITIZE_DOM = true;
  let SANITIZE_NAMED_PROPS = false;
  const SANITIZE_NAMED_PROPS_PREFIX = "user-content-";
  let KEEP_CONTENT = true;
  let IN_PLACE = false;
  let IN_PLACE_VISITED = null;
  let IN_PLACE_RETURNS = null;
  let USE_PROFILES = false;
  let FORBID_CONTENTS = null;
  const DEFAULT_FORBID_CONTENTS = addToSet({}, [
    "annotation-xml",
    "audio",
    "colgroup",
    "desc",
    "foreignobject",
    "head",
    "iframe",
    "math",
    "mi",
    "mn",
    "mo",
    "ms",
    "mtext",
    "noembed",
    "noframes",
    "noscript",
    "plaintext",
    "script",
    "selectedcontent",
    "style",
    "svg",
    "template",
    "thead",
    "title",
    "video",
    "xmp"
  ]);
  let DATA_URI_TAGS = null;
  const DEFAULT_DATA_URI_TAGS = addToSet({}, [
    "audio",
    "video",
    "img",
    "source",
    "image",
    "track"
  ]);
  let URI_SAFE_ATTRIBUTES = null;
  const DEFAULT_URI_SAFE_ATTRIBUTES = addToSet({}, [
    "alt",
    "class",
    "for",
    "id",
    "label",
    "name",
    "pattern",
    "placeholder",
    "role",
    "summary",
    "title",
    "value",
    "style",
    "xmlns"
  ]);
  const MATHML_NAMESPACE = "http://www.w3.org/1998/Math/MathML";
  const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
  const HTML_NAMESPACE = "http://www.w3.org/1999/xhtml";
  let NAMESPACE = HTML_NAMESPACE;
  let IS_EMPTY_INPUT = false;
  let ALLOWED_NAMESPACES = null;
  const DEFAULT_ALLOWED_NAMESPACES = addToSet({}, [
    MATHML_NAMESPACE,
    SVG_NAMESPACE,
    HTML_NAMESPACE
  ], stringToString);
  const DEFAULT_MATHML_TEXT_INTEGRATION_POINTS = freeze(addToSet({}, [
    "mi",
    "mo",
    "mn",
    "ms",
    "mtext"
  ]));
  let MATHML_TEXT_INTEGRATION_POINTS = null;
  const DEFAULT_HTML_INTEGRATION_POINTS = freeze(addToSet({}, ["annotation-xml"]));
  let HTML_INTEGRATION_POINTS = null;
  const DEFAULT_CUSTOM_ELEMENT_HANDLING = freeze(create(null));
  const COMMON_SVG_AND_HTML_ELEMENTS = addToSet({}, [
    "title",
    "style",
    "font",
    "a",
    "script"
  ]);
  let PARSER_MEDIA_TYPE = null;
  const SUPPORTED_PARSER_MEDIA_TYPES = ["application/xhtml+xml", "text/html"];
  const DEFAULT_PARSER_MEDIA_TYPE = "text/html";
  let transformCaseFunc = null;
  let CONFIG = null;
  let ACTIVE_CONFIG = null;
  const formElement = document2.createElement("form");
  const isRegexOrFunction = function isRegexOrFunction2(testValue) {
    return testValue instanceof RegExp || testValue instanceof Function;
  };
  const _parseConfig = function _parseConfig2() {
    let cfg = arguments.length > 0 && arguments[0] !== void 0 ? arguments[0] : {};
    if (!cfg || typeof cfg !== "object") cfg = {};
    cfg = clone(cfg);
    PARSER_MEDIA_TYPE = SUPPORTED_PARSER_MEDIA_TYPES.indexOf(cfg.PARSER_MEDIA_TYPE) === -1 ? DEFAULT_PARSER_MEDIA_TYPE : cfg.PARSER_MEDIA_TYPE;
    transformCaseFunc = PARSER_MEDIA_TYPE === "application/xhtml+xml" ? stringToString : stringToLowerCase;
    ALLOWED_TAGS = _resolveSetOption(cfg, "ALLOWED_TAGS", DEFAULT_ALLOWED_TAGS, { transform: transformCaseFunc });
    ALLOWED_ATTR = _resolveSetOption(cfg, "ALLOWED_ATTR", DEFAULT_ALLOWED_ATTR, { transform: transformCaseFunc });
    ALLOWED_NAMESPACES = _resolveSetOption(cfg, "ALLOWED_NAMESPACES", DEFAULT_ALLOWED_NAMESPACES, { transform: stringToString });
    URI_SAFE_ATTRIBUTES = _resolveSetOption(cfg, "ADD_URI_SAFE_ATTR", DEFAULT_URI_SAFE_ATTRIBUTES, {
      transform: transformCaseFunc,
      base: DEFAULT_URI_SAFE_ATTRIBUTES
    });
    DATA_URI_TAGS = _resolveSetOption(cfg, "ADD_DATA_URI_TAGS", DEFAULT_DATA_URI_TAGS, {
      transform: transformCaseFunc,
      base: DEFAULT_DATA_URI_TAGS
    });
    FORBID_CONTENTS = _resolveSetOption(cfg, "FORBID_CONTENTS", DEFAULT_FORBID_CONTENTS, { transform: transformCaseFunc });
    FORBID_TAGS = _resolveSetOption(cfg, "FORBID_TAGS", create(null), { transform: transformCaseFunc });
    FORBID_ATTR = _resolveSetOption(cfg, "FORBID_ATTR", create(null), { transform: transformCaseFunc });
    USE_PROFILES = objectHasOwnProperty(cfg, "USE_PROFILES") ? cfg.USE_PROFILES && typeof cfg.USE_PROFILES === "object" ? clone(cfg.USE_PROFILES) : cfg.USE_PROFILES : false;
    ALLOW_ARIA_ATTR = cfg.ALLOW_ARIA_ATTR !== false;
    ALLOW_DATA_ATTR = cfg.ALLOW_DATA_ATTR !== false;
    ALLOW_UNKNOWN_PROTOCOLS = cfg.ALLOW_UNKNOWN_PROTOCOLS || false;
    ALLOW_SELF_CLOSE_IN_ATTR = cfg.ALLOW_SELF_CLOSE_IN_ATTR !== false;
    SAFE_FOR_TEMPLATES = cfg.SAFE_FOR_TEMPLATES || false;
    SAFE_FOR_XML = cfg.SAFE_FOR_XML !== false;
    WHOLE_DOCUMENT = cfg.WHOLE_DOCUMENT || false;
    RETURN_DOM = cfg.RETURN_DOM || false;
    RETURN_DOM_FRAGMENT = cfg.RETURN_DOM_FRAGMENT || false;
    RETURN_TRUSTED_TYPE = cfg.RETURN_TRUSTED_TYPE || false;
    FORCE_BODY = cfg.FORCE_BODY || false;
    SANITIZE_DOM = cfg.SANITIZE_DOM !== false;
    SANITIZE_NAMED_PROPS = cfg.SANITIZE_NAMED_PROPS || false;
    KEEP_CONTENT = cfg.KEEP_CONTENT !== false;
    IN_PLACE = cfg.IN_PLACE || false;
    IS_ALLOWED_URI$1 = isRegex(cfg.ALLOWED_URI_REGEXP) ? cfg.ALLOWED_URI_REGEXP : IS_ALLOWED_URI;
    NAMESPACE = typeof cfg.NAMESPACE === "string" ? cfg.NAMESPACE : HTML_NAMESPACE;
    MATHML_TEXT_INTEGRATION_POINTS = _resolveObjectOption(cfg, "MATHML_TEXT_INTEGRATION_POINTS", DEFAULT_MATHML_TEXT_INTEGRATION_POINTS);
    HTML_INTEGRATION_POINTS = _resolveObjectOption(cfg, "HTML_INTEGRATION_POINTS", DEFAULT_HTML_INTEGRATION_POINTS);
    const customElementHandling = _resolveObjectOption(cfg, "CUSTOM_ELEMENT_HANDLING", DEFAULT_CUSTOM_ELEMENT_HANDLING);
    CUSTOM_ELEMENT_HANDLING = create(null);
    if (objectHasOwnProperty(customElementHandling, "tagNameCheck") && isRegexOrFunction(customElementHandling.tagNameCheck)) CUSTOM_ELEMENT_HANDLING.tagNameCheck = customElementHandling.tagNameCheck;
    if (objectHasOwnProperty(customElementHandling, "attributeNameCheck") && isRegexOrFunction(customElementHandling.attributeNameCheck)) CUSTOM_ELEMENT_HANDLING.attributeNameCheck = customElementHandling.attributeNameCheck;
    if (objectHasOwnProperty(customElementHandling, "allowCustomizedBuiltInElements") && typeof customElementHandling.allowCustomizedBuiltInElements === "boolean") CUSTOM_ELEMENT_HANDLING.allowCustomizedBuiltInElements = customElementHandling.allowCustomizedBuiltInElements;
    seal(CUSTOM_ELEMENT_HANDLING);
    if (SAFE_FOR_TEMPLATES) ALLOW_DATA_ATTR = false;
    if (RETURN_DOM_FRAGMENT) RETURN_DOM = true;
    if (USE_PROFILES) {
      if ((objectHasOwnProperty(cfg, "ALLOWED_TAGS") || objectHasOwnProperty(cfg, "ALLOWED_ATTR")) && typeof console !== "undefined" && typeof console.warn === "function") console.warn("DOMPurify: USE_PROFILES overrides ALLOWED_TAGS and ALLOWED_ATTR. Do not use these options together.");
      ALLOWED_TAGS = addToSet({}, text);
      ALLOWED_ATTR = create(null);
      if (USE_PROFILES.html === true) {
        addToSet(ALLOWED_TAGS, html$1);
        addToSet(ALLOWED_ATTR, html);
      }
      if (USE_PROFILES.svg === true) {
        addToSet(ALLOWED_TAGS, svg$1);
        addToSet(ALLOWED_ATTR, svg);
        addToSet(ALLOWED_ATTR, xml);
      }
      if (USE_PROFILES.svgFilters === true) {
        addToSet(ALLOWED_TAGS, svgFilters);
        addToSet(ALLOWED_ATTR, svg);
        addToSet(ALLOWED_ATTR, xml);
      }
      if (USE_PROFILES.mathMl === true) {
        addToSet(ALLOWED_TAGS, mathMl$1);
        addToSet(ALLOWED_ATTR, mathMl);
        addToSet(ALLOWED_ATTR, xml);
      }
    }
    EXTRA_ELEMENT_HANDLING.tagCheck = null;
    EXTRA_ELEMENT_HANDLING.attributeCheck = null;
    if (objectHasOwnProperty(cfg, "ADD_TAGS")) {
      if (typeof cfg.ADD_TAGS === "function") EXTRA_ELEMENT_HANDLING.tagCheck = cfg.ADD_TAGS;
      else if (arrayIsArray(cfg.ADD_TAGS)) {
        if (ALLOWED_TAGS === DEFAULT_ALLOWED_TAGS) ALLOWED_TAGS = cloneSet(ALLOWED_TAGS);
        addToSet(ALLOWED_TAGS, cfg.ADD_TAGS, transformCaseFunc);
      }
    }
    if (objectHasOwnProperty(cfg, "ADD_ATTR")) {
      if (typeof cfg.ADD_ATTR === "function") EXTRA_ELEMENT_HANDLING.attributeCheck = cfg.ADD_ATTR;
      else if (arrayIsArray(cfg.ADD_ATTR)) {
        if (ALLOWED_ATTR === DEFAULT_ALLOWED_ATTR) ALLOWED_ATTR = cloneSet(ALLOWED_ATTR);
        addToSet(ALLOWED_ATTR, cfg.ADD_ATTR, transformCaseFunc);
      }
    }
    if (objectHasOwnProperty(cfg, "ADD_FORBID_CONTENTS") && arrayIsArray(cfg.ADD_FORBID_CONTENTS)) {
      if (FORBID_CONTENTS === DEFAULT_FORBID_CONTENTS) FORBID_CONTENTS = cloneSet(FORBID_CONTENTS);
      addToSet(FORBID_CONTENTS, cfg.ADD_FORBID_CONTENTS, transformCaseFunc);
    }
    if (KEEP_CONTENT) ALLOWED_TAGS["#text"] = true;
    if (WHOLE_DOCUMENT) addToSet(ALLOWED_TAGS, [
      "html",
      "head",
      "body"
    ]);
    if (ALLOWED_TAGS.table) {
      ALLOWED_TAGS.tbody = true;
      delete FORBID_TAGS.tbody;
    }
    if (cfg.TRUSTED_TYPES_POLICY) {
      if (typeof cfg.TRUSTED_TYPES_POLICY.createHTML !== "function") throw typeErrorCreate('TRUSTED_TYPES_POLICY configuration option must provide a "createHTML" hook.');
      if (typeof cfg.TRUSTED_TYPES_POLICY.createScriptURL !== "function") throw typeErrorCreate('TRUSTED_TYPES_POLICY configuration option must provide a "createScriptURL" hook.');
      const previousTrustedTypesPolicy = trustedTypesPolicy;
      trustedTypesPolicy = cfg.TRUSTED_TYPES_POLICY;
      try {
        emptyHTML = _createTrustedHTML("");
      } catch (error) {
        trustedTypesPolicy = previousTrustedTypesPolicy;
        throw error;
      }
    } else if (cfg.TRUSTED_TYPES_POLICY === null) {
      trustedTypesPolicy = void 0;
      emptyHTML = "";
    } else {
      if (trustedTypesPolicy === void 0) trustedTypesPolicy = _getDefaultTrustedTypesPolicy();
      if (trustedTypesPolicy && typeof emptyHTML === "string") emptyHTML = _createTrustedHTML("");
    }
    CONFIG = freeze(cfg);
  };
  const ALL_SVG_TAGS = addToSet({}, [
    ...svg$1,
    ...svgFilters,
    ...svgDisallowed
  ]);
  const ALL_MATHML_TAGS = addToSet({}, [...mathMl$1, ...mathMlDisallowed]);
  const _checkSvgNamespace = function _checkSvgNamespace2(tagName, parentNamespace, parentTagName) {
    if (parentNamespace === HTML_NAMESPACE) return tagName === "svg";
    if (parentNamespace === MATHML_NAMESPACE) return tagName === "svg" && (parentTagName === "annotation-xml" || MATHML_TEXT_INTEGRATION_POINTS[parentTagName]);
    return Boolean(ALL_SVG_TAGS[tagName]);
  };
  const _checkMathMlNamespace = function _checkMathMlNamespace2(tagName, parentNamespace, parentTagName) {
    if (parentNamespace === HTML_NAMESPACE) return tagName === "math";
    if (parentNamespace === SVG_NAMESPACE) return tagName === "math" && HTML_INTEGRATION_POINTS[parentTagName];
    return Boolean(ALL_MATHML_TAGS[tagName]);
  };
  const _checkHtmlNamespace = function _checkHtmlNamespace2(tagName, parentNamespace, parentTagName) {
    if (parentNamespace === SVG_NAMESPACE && !HTML_INTEGRATION_POINTS[parentTagName]) return false;
    if (parentNamespace === MATHML_NAMESPACE && !MATHML_TEXT_INTEGRATION_POINTS[parentTagName]) return false;
    return !ALL_MATHML_TAGS[tagName] && (COMMON_SVG_AND_HTML_ELEMENTS[tagName] || !ALL_SVG_TAGS[tagName]);
  };
  const _checkValidNamespace = function _checkValidNamespace2(element) {
    const elementNamespace = _readNamespaceURI(element);
    const tagName = stringToLowerCase(_readNodeName(element));
    const parentNode = getParentNode(element);
    let parentNamespace = NAMESPACE;
    let parentTagName = "template";
    if (parentNode && _readNodeType(parentNode) === NODE_TYPE.element) {
      parentNamespace = _readNamespaceURI(parentNode);
      parentTagName = stringToLowerCase(_readNodeName(parentNode));
    }
    if (!ALLOWED_NAMESPACES[elementNamespace]) return false;
    if (elementNamespace === SVG_NAMESPACE) return _checkSvgNamespace(tagName, parentNamespace, parentTagName);
    if (elementNamespace === MATHML_NAMESPACE) return _checkMathMlNamespace(tagName, parentNamespace, parentTagName);
    if (elementNamespace === HTML_NAMESPACE) return _checkHtmlNamespace(tagName, parentNamespace, parentTagName);
    return PARSER_MEDIA_TYPE === "application/xhtml+xml";
  };
  const _forceRemove = function _forceRemove2(node) {
    arrayPush(DOMPurify.removed, { element: node });
    _unmarkVisited(node);
    try {
      getParentNode(node).removeChild(node);
    } catch (_) {
      remove(node);
      if (!getParentNode(node)) throw typeErrorCreate("a node selected for removal could not be detached from its tree and cannot be safely returned; refusing to sanitize in place");
    }
  };
  const _stripAttributeNode = function _stripAttributeNode2(element, attribute, name) {
    try {
      removeAttributeNode(element, attribute);
    } catch (_) {
      try {
        element.removeAttribute(name);
      } catch (_2) {
      }
    }
  };
  const _neutralizeRoot = function _neutralizeRoot2(root) {
    _neutralizeSubtree(root);
    const childNodes = getChildNodes(root);
    if (childNodes) arrayForEach(arraySlice(childNodes), (child) => {
      try {
        removeChild(root, child);
      } catch (_) {
      }
    });
    if (_readNodeType(root) === NODE_TYPE.element) _stripAttributes(root, false);
  };
  const _removeAttribute = function _removeAttribute2(name, element, attr) {
    if (!attr) try {
      attr = element.getAttributeNode(name);
    } catch (_) {
      attr = null;
    }
    arrayPush(DOMPurify.removed, {
      attribute: attr || null,
      from: element
    });
    if (attr) _stripAttributeNode(element, attr, name);
    else try {
      element.removeAttribute(name);
    } catch (_) {
    }
    if (name === "is") {
      if (RETURN_DOM || RETURN_DOM_FRAGMENT) try {
        _forceRemove(element);
      } catch (_) {
      }
      else try {
        element.setAttribute(name, "");
      } catch (_) {
      }
    }
  };
  const _stripAttributes = function _stripAttributes2(element, keepAllowed) {
    const attributes = getAttributes(element);
    if (!attributes) return;
    for (let i = attributes.length - 1; i >= 0; --i) {
      const attribute = attributes[i];
      const name = attribute && attribute.name;
      if (typeof name === "string" && !(keepAllowed && ALLOWED_ATTR[transformCaseFunc(name)])) _stripAttributeNode(element, attribute, name);
    }
  };
  const _walkTree = function _walkTree2(root, visit) {
    let intoShadow = arguments.length > 2 && arguments[2] !== void 0 ? arguments[2] : false;
    const stack = [root];
    while (stack.length > 0) {
      const node = stack.pop();
      if (visit(node) === false) continue;
      if (intoShadow && _readNodeType(node) === NODE_TYPE.element) {
        const shadowRoot = getShadowRoot(node);
        if (_isDocumentFragment(shadowRoot)) stack.push(shadowRoot);
      }
      const childNodes = getChildNodes(node);
      if (childNodes) for (let i = childNodes.length - 1; i >= 0; --i) stack.push(childNodes[i]);
    }
  };
  const _neutralizeSubtree = function _neutralizeSubtree2(root) {
    _walkTree(root, (node) => {
      if (_readNodeType(node) === NODE_TYPE.element) _stripAttributes(node, true);
    });
  };
  const _collectLiveNodes = function _collectLiveNodes2(root) {
    const nodes = [];
    _walkTree(root, (node) => {
      nodes.push(node);
    }, true);
    return nodes;
  };
  const _neutralizeEscapedElements = function _neutralizeEscapedElements2(root, before) {
    const reachable = setCreate();
    arrayForEach(_collectLiveNodes(root), (node) => {
      if (_readNodeType(node) === NODE_TYPE.element) setAdd(reachable, node);
    });
    arrayForEach(before, (node) => {
      if (_readNodeType(node) === NODE_TYPE.element && !setHas(reachable, node)) _stripAttributes(node, true);
    });
  };
  const _neutralizeDiscarded = function _neutralizeDiscarded2(root, before) {
    let rootRemoved = false;
    arrayForEach(DOMPurify.removed, (entry) => {
      if (entry.element) {
        rootRemoved = rootRemoved || entry.element === root;
        _neutralizeSubtree(entry.element);
      }
    });
    _neutralizeEscapedElements(root, before);
    return rootRemoved;
  };
  const _failClosed = function _failClosed2(root, before) {
    _neutralizeRoot(root);
    _neutralizeDiscarded(root, before);
  };
  const MAX_UNVISITED_ROUNDS = 8;
  const _sanitizeUnvisitedNodes = function _sanitizeUnvisitedNodes2(root, before) {
    const visited = IN_PLACE_VISITED;
    let original = null;
    const getOriginal = () => {
      if (!original) {
        original = setCreate();
        arrayForEach(before, (beforeNode) => {
          setAdd(original, beforeNode);
        });
      }
      return original;
    };
    for (let round = 0; ; round++) {
      const live = _collectLiveNodes(root);
      const containers = [root];
      let pending = false;
      arrayForEach(live, (node) => {
        if (_readNodeType(node) === NODE_TYPE.documentFragment) arrayPush(containers, node);
        else if (!pending && !setHas(visited, node)) pending = setHas(getOriginal(), node);
      });
      if (!pending) return;
      if (round >= MAX_UNVISITED_ROUNDS) throw typeErrorCreate("the tree kept changing during in-place sanitization; refusing to return it");
      arrayForEach(containers, (container, index) => {
        _sanitizeUnvisitedIn(container, index > 0, root, getOriginal());
      });
    }
  };
  const _sanitizeUnvisitedIn = function _sanitizeUnvisitedIn2(container, inShadow, root, original) {
    const iterator = _createNodeIterator(container);
    let node;
    while (node = iterator.nextNode()) {
      if (!setHas(original, node) || setHas(IN_PLACE_VISITED, node)) continue;
      if (inShadow) _executeHooks(hooks.uponSanitizeShadowNode, node, null);
      _sanitizeNode(node, root);
    }
  };
  const _markVisited = function _markVisited2(node) {
    if (!IN_PLACE_VISITED) return;
    setAdd(IN_PLACE_VISITED, node);
    const returns = mapGet(IN_PLACE_RETURNS, node);
    if (returns === void 0) return;
    if (returns >= MAX_UNVISITED_ROUNDS) throw typeErrorCreate("the tree kept changing during in-place sanitization; refusing to return it");
    mapSet(IN_PLACE_RETURNS, node, returns + 1);
  };
  const _unmarkVisited = function _unmarkVisited2(node) {
    if (!IN_PLACE_VISITED) return;
    setDelete(IN_PLACE_VISITED, node);
    if (mapGet(IN_PLACE_RETURNS, node) === void 0) mapSet(IN_PLACE_RETURNS, node, 0);
  };
  const _isPatchLinkageAttribute = function _isPatchLinkageAttribute2(lcName, lcTag) {
    if (!SAFE_FOR_XML) return false;
    if (lcName === "patchsrc") return true;
    return lcName === "for" && lcTag !== "label" && lcTag !== "output";
  };
  const _neutralizePatchLinkage = function _neutralizePatchLinkage2(root) {
    if (!SAFE_FOR_XML) return;
    _walkTree(root, (node) => {
      const nodeType = _readNodeType(node);
      if (nodeType === NODE_TYPE.processingInstruction || nodeType === NODE_TYPE.comment && regExpTest(COMMENT_MARKUP_PROBE, node.data)) {
        try {
          remove(node);
        } catch (_) {
        }
        return false;
      }
      if (nodeType === NODE_TYPE.element) {
        const element = node;
        const lcTag = transformCaseFunc(_readNodeName(node));
        try {
          if (element.hasAttribute && element.hasAttribute("patchsrc")) element.removeAttribute("patchsrc");
          if (element.hasAttribute && element.hasAttribute("for") && _isPatchLinkageAttribute("for", lcTag)) element.removeAttribute("for");
        } catch (_) {
        }
      }
      return true;
    });
  };
  const _initDocument = function _initDocument2(dirty) {
    let doc = null;
    let leadingWhitespace = null;
    if (FORCE_BODY) dirty = "<remove></remove>" + dirty;
    else {
      const matches = stringMatch(dirty, LEADING_WHITESPACE);
      leadingWhitespace = matches && matches[0];
    }
    if (PARSER_MEDIA_TYPE === "application/xhtml+xml" && NAMESPACE === HTML_NAMESPACE) dirty = '<html xmlns="http://www.w3.org/1999/xhtml"><head></head><body>' + dirty + "</body></html>";
    const dirtyPayload = trustedTypesPolicy ? _createTrustedHTML(dirty) : dirty;
    if (NAMESPACE === HTML_NAMESPACE) try {
      doc = new DOMParser().parseFromString(dirtyPayload, PARSER_MEDIA_TYPE);
    } catch (_) {
    }
    if (!doc || !doc.documentElement) {
      doc = implementation.createDocument(NAMESPACE, "template", null);
      try {
        doc.documentElement.innerHTML = IS_EMPTY_INPUT ? emptyHTML : dirtyPayload;
      } catch (_) {
      }
    }
    const body = doc.body || doc.documentElement;
    if (dirty && leadingWhitespace) body.insertBefore(document2.createTextNode(leadingWhitespace), body.childNodes[0] || null);
    if (NAMESPACE === HTML_NAMESPACE) return getElementsByTagName.call(doc, WHOLE_DOCUMENT ? "html" : "body")[0];
    return WHOLE_DOCUMENT ? doc.documentElement : body;
  };
  const _createNodeIterator = function _createNodeIterator2(root) {
    let characterDataOnly = arguments.length > 1 && arguments[1] !== void 0 ? arguments[1] : false;
    const doc = getOwnerDocument ? getOwnerDocument(root) : root.ownerDocument;
    return createNodeIterator.call(doc || root, root, (characterDataOnly ? 0 : NodeFilter2.SHOW_ELEMENT) | NodeFilter2.SHOW_COMMENT | NodeFilter2.SHOW_TEXT | NodeFilter2.SHOW_PROCESSING_INSTRUCTION | NodeFilter2.SHOW_CDATA_SECTION, null);
  };
  const _stripTemplateExpressions = function _stripTemplateExpressions2(value) {
    value = stringReplace(value, MUSTACHE_EXPR$1, " ");
    value = stringReplace(value, ERB_EXPR$1, " ");
    value = stringReplace(value, TMPLIT_EXPR$1, " ");
    return value;
  };
  const _scrubTemplateExpressions2 = function _scrubTemplateExpressions(node) {
    var _node$querySelectorAl;
    _scrubOwnCharacterData(node);
    const templates = (_node$querySelectorAl = node.querySelectorAll) === null || _node$querySelectorAl === void 0 ? void 0 : _node$querySelectorAl.call(node, "template");
    if (templates) arrayForEach(templates, (tmpl) => {
      if (_isDocumentFragment(tmpl.content)) _scrubTemplateExpressions2(tmpl.content);
    });
  };
  const TABLE_STRUCTURE = "table,tbody,thead,tfoot,tr,colgroup";
  const TABLE_CONTENT = addToSet({}, [
    "caption",
    "colgroup",
    "col",
    "thead",
    "tbody",
    "tfoot",
    "tr",
    "td",
    "th",
    "style",
    "script",
    "template"
  ]);
  const _fosterTableContent = function _fosterTableContent2(root) {
    var _root$querySelectorAl;
    if (PARSER_MEDIA_TYPE === "application/xhtml+xml") return;
    const structures = (_root$querySelectorAl = root.querySelectorAll) === null || _root$querySelectorAl === void 0 ? void 0 : _root$querySelectorAl.call(root, TABLE_STRUCTURE);
    if (!structures || structures.length === 0) return;
    arrayForEach(structures, (structure) => {
      arrayForEach(arraySlice(getChildNodes(structure)), (child) => {
        const nodeType = _readNodeType(child);
        if (!(nodeType === NODE_TYPE.text ? regExpTest(NON_WHITESPACE, child.data) : nodeType === NODE_TYPE.element && !TABLE_CONTENT[stringToLowerCase(_readNodeName(child))])) return;
        let table = structure;
        while (table && stringToLowerCase(_readNodeName(table)) !== "table") table = table === root ? null : getParentNode(table);
        const tableParent = table && table !== root ? getParentNode(table) : null;
        if (tableParent) try {
          tableParent.insertBefore(child, table);
        } catch (_) {
        }
      });
    });
  };
  const _scrubOwnCharacterData = function _scrubOwnCharacterData2(node) {
    _fosterTableContent(node);
    node.normalize();
    const walker = _createNodeIterator(node, true);
    let previousText = null;
    let currentNode = walker.nextNode();
    while (currentNode) {
      let data = currentNode.data;
      if (regExpTest(NUL, data)) {
        data = stringReplace(data, NUL, "");
        currentNode.data = data;
      }
      if (regExpTest(TMPL_MARKER, data)) {
        data = _stripTemplateExpressions(data);
        currentNode.data = data;
      }
      if (data && _readNodeType(currentNode) === NODE_TYPE.text) {
        if (previousText) {
          const tail = previousText.data;
          const boundary = tail[tail.length - 1] + data[0];
          if (regExpTest(TMPL_MARKER, boundary)) previousText.data = _stripTemplateExpressions(tail + data[0]);
        }
        previousText = currentNode;
      }
      currentNode = walker.nextNode();
    }
  };
  const _isClobbered = function _isClobbered2(element) {
    const realTagName = getNodeName ? getNodeName(element) : null;
    if (typeof realTagName !== "string") return false;
    if (transformCaseFunc(realTagName) !== "form") return false;
    return typeof element.nodeName !== "string" || typeof element.textContent !== "string" || typeof element.removeChild !== "function" || element.attributes !== getAttributes(element) || typeof element.removeAttribute !== "function" || typeof element.removeAttributeNode !== "function" || typeof element.getAttributeNode !== "function" || typeof element.setAttribute !== "function" || typeof element.namespaceURI !== "string" || typeof element.insertBefore !== "function" || typeof element.hasChildNodes !== "function" || element.nodeType !== getNodeType(element) || element.childNodes !== getChildNodes(element);
  };
  const _nodeTypeOf = function _nodeTypeOf2(value) {
    if (!getNodeType || typeof value !== "object" || value === null) return null;
    try {
      const nodeType = getNodeType(value);
      return typeof nodeType === "number" ? nodeType : null;
    } catch (_) {
      return null;
    }
  };
  const _isDocumentFragment = function _isDocumentFragment2(value) {
    return _nodeTypeOf(value) === NODE_TYPE.documentFragment;
  };
  const _isNode = function _isNode2(value) {
    return _nodeTypeOf(value) !== null;
  };
  function _executeHooks(hooks2, currentNode, data) {
    if (hooks2.length === 0) return;
    arrayForEach(hooks2, (hook) => {
      hook.call(DOMPurify, currentNode, data, CONFIG);
    });
  }
  const _isMalformedElement = function _isMalformedElement2(currentNode, tagName) {
    const isVoid = Boolean(VOID_ELEMENTS[tagName]);
    const literal = Boolean(LITERAL_TEXT_ELEMENTS[tagName]);
    if (!isVoid && !literal && !ESCAPABLE_TEXT_ELEMENTS[tagName]) return false;
    if (_readNamespaceURI(currentNode) !== HTML_NAMESPACE) return false;
    if (isVoid) return currentNode.hasChildNodes();
    if (_isNode(currentNode.firstElementChild)) return true;
    return literal && typeof currentNode.textContent === "string" && regExpTest(ELEMENT_MARKUP_PROBE, currentNode.textContent);
  };
  const _isUnsafeNode = function _isUnsafeNode2(currentNode, tagName, nodeType) {
    if (SAFE_FOR_XML && nodeType === NODE_TYPE.element && currentNode.hasChildNodes() && !_isNode(currentNode.firstElementChild) && regExpTest(ELEMENT_MARKUP_PROBE, currentNode.textContent) && regExpTest(ELEMENT_MARKUP_PROBE, currentNode.innerHTML)) return true;
    if (SAFE_FOR_XML && nodeType === NODE_TYPE.element && _isMalformedElement(currentNode, tagName)) return true;
    if (nodeType === NODE_TYPE.processingInstruction) return true;
    if (SAFE_FOR_XML && nodeType === NODE_TYPE.comment && regExpTest(COMMENT_UNSAFE, currentNode.data)) return true;
    return false;
  };
  const _matchesNameCheck = function _matchesNameCheck2(check, name) {
    if (check instanceof RegExp) return regExpTest(check, name);
    if (check instanceof Function) {
      for (var _len = arguments.length, args = new Array(_len > 2 ? _len - 2 : 0), _key = 2; _key < _len; _key++) args[_key - 2] = arguments[_key];
      return Boolean(check(name, ...args));
    }
    return false;
  };
  const _sanitizeDisallowedNode = function _sanitizeDisallowedNode2(currentNode, tagName, root) {
    if (!FORBID_TAGS[tagName] && _isBasicCustomElement(tagName) && _matchesNameCheck(CUSTOM_ELEMENT_HANDLING.tagNameCheck, tagName)) return false;
    if (KEEP_CONTENT && !FORBID_CONTENTS[tagName] && !FORBID_CONTENTS[stringToLowerCase(tagName)]) {
      const parentNode = getParentNode(currentNode);
      const childNodes = getChildNodes(currentNode);
      if (childNodes && parentNode) {
        const childCount = childNodes.length;
        for (let i = childCount - 1; i >= 0; --i) {
          const hoisted = currentNode === root ? cloneNode(childNodes[i], true) : childNodes[i];
          parentNode.insertBefore(hoisted, getNextSibling(currentNode));
        }
      }
    }
    _forceRemove(currentNode);
    return true;
  };
  const _forkSharedAllowlist = function _forkSharedAllowlist2(hookList, set, defaultSet, setConfigSet) {
    if (hookList.length === 0) return set;
    return set === defaultSet || set === setConfigSet ? cloneSet(set) : set;
  };
  const _handleHookDetachedNode = function _handleHookDetachedNode2(currentNode, root) {
    if (currentNode === root || getParentNode(currentNode) !== null) return false;
    if (IN_PLACE) _neutralizeSubtree(currentNode);
    _unmarkVisited(currentNode);
    return true;
  };
  const _sanitizeElements = function _sanitizeElements2(currentNode, root) {
    _markVisited(currentNode);
    _executeHooks(hooks.beforeSanitizeElements, currentNode, null);
    if (_handleHookDetachedNode(currentNode, root)) return true;
    if (_isClobbered(currentNode)) {
      _forceRemove(currentNode);
      return true;
    }
    const tagName = transformCaseFunc(_readNodeName(currentNode));
    const nodeType = _readNodeType(currentNode);
    ALLOWED_TAGS = _forkSharedAllowlist(hooks.uponSanitizeElement, ALLOWED_TAGS, DEFAULT_ALLOWED_TAGS, SET_CONFIG_ALLOWED_TAGS);
    _executeHooks(hooks.uponSanitizeElement, currentNode, {
      tagName,
      allowedTags: ALLOWED_TAGS
    });
    if (_handleHookDetachedNode(currentNode, root)) return true;
    if (_isUnsafeNode(currentNode, tagName, nodeType)) {
      _forceRemove(currentNode);
      return true;
    }
    if ((FORBID_TAGS[tagName] || !(EXTRA_ELEMENT_HANDLING.tagCheck instanceof Function && EXTRA_ELEMENT_HANDLING.tagCheck(tagName)) && !ALLOWED_TAGS[tagName]) && _sanitizeDisallowedNode(currentNode, tagName, root)) return true;
    if (nodeType === NODE_TYPE.element && !_checkValidNamespace(currentNode)) {
      _forceRemove(currentNode);
      return true;
    }
    if ((tagName === "noscript" || tagName === "noembed" || tagName === "noframes") && regExpTest(FALLBACK_TAG_CLOSE, currentNode.innerHTML)) {
      _forceRemove(currentNode);
      return true;
    }
    if (SAFE_FOR_TEMPLATES && nodeType === NODE_TYPE.text) {
      const text2 = currentNode.textContent;
      const content = _stripTemplateExpressions(text2);
      if (text2 !== content) {
        arrayPush(DOMPurify.removed, { element: currentNode.cloneNode() });
        currentNode.textContent = content;
      }
    }
    _executeHooks(hooks.afterSanitizeElements, currentNode, null);
    return _handleHookDetachedNode(currentNode, root);
  };
  const _isValidAttribute = function _isValidAttribute2(lcTag, lcName, value) {
    if (FORBID_ATTR[lcName]) return false;
    if (_isPatchLinkageAttribute(lcName, lcTag)) return false;
    if (SANITIZE_DOM && (lcName === "id" || lcName === "name") && (value in document2 || value in formElement)) return false;
    const nameIsPermitted = ALLOWED_ATTR[lcName] || EXTRA_ELEMENT_HANDLING.attributeCheck instanceof Function && EXTRA_ELEMENT_HANDLING.attributeCheck(lcName, lcTag);
    if (ALLOW_DATA_ATTR && regExpTest(DATA_ATTR$1, lcName)) return true;
    if (ALLOW_ARIA_ATTR && regExpTest(ARIA_ATTR$1, lcName)) return true;
    if (!nameIsPermitted) return _isBasicCustomElement(lcTag) && _matchesNameCheck(CUSTOM_ELEMENT_HANDLING.tagNameCheck, lcTag) && _matchesNameCheck(CUSTOM_ELEMENT_HANDLING.attributeNameCheck, lcName, lcTag) || lcName === "is" && CUSTOM_ELEMENT_HANDLING.allowCustomizedBuiltInElements && _matchesNameCheck(CUSTOM_ELEMENT_HANDLING.tagNameCheck, value);
    if (URI_SAFE_ATTRIBUTES[lcName]) return true;
    const compactValue = stringReplace(value, ATTR_WHITESPACE$1, "");
    if (regExpTest(IS_ALLOWED_URI$1, compactValue)) return true;
    if ((lcName === "src" || lcName === "xlink:href" || lcName === "href") && lcTag !== "script" && stringIndexOf(value, "data:") === 0 && DATA_URI_TAGS[lcTag]) return true;
    if (ALLOW_UNKNOWN_PROTOCOLS && !regExpTest(IS_SCRIPT_OR_DATA$1, compactValue)) return true;
    return !value;
  };
  const RESERVED_CUSTOM_ELEMENT_NAMES = addToSet({}, [
    "annotation-xml",
    "color-profile",
    "font-face",
    "font-face-format",
    "font-face-name",
    "font-face-src",
    "font-face-uri",
    "missing-glyph"
  ]);
  const _isBasicCustomElement = function _isBasicCustomElement2(tagName) {
    return !RESERVED_CUSTOM_ELEMENT_NAMES[stringToLowerCase(tagName)] && regExpTest(CUSTOM_ELEMENT$1, tagName);
  };
  const _applyTrustedTypesToAttribute = function _applyTrustedTypesToAttribute2(lcTag, lcName, namespaceURI, value) {
    if (trustedTypesPolicy && typeof trustedTypes === "object" && typeof trustedTypes.getAttributeType === "function" && !namespaceURI) switch (trustedTypes.getAttributeType(lcTag, lcName)) {
      case "TrustedHTML":
        return _createTrustedHTML(value);
      case "TrustedScriptURL":
        return _createTrustedScriptURL(value);
    }
    return value;
  };
  const _setAttributeValue = function _setAttributeValue2(currentNode, name, namespaceURI, value) {
    try {
      if (namespaceURI) currentNode.setAttributeNS(namespaceURI, name, value);
      else currentNode.setAttribute(name, value);
      if (_isClobbered(currentNode)) {
        _forceRemove(currentNode);
        return false;
      }
      return true;
    } catch (_) {
      _removeAttribute(name, currentNode);
      return false;
    }
  };
  const _isUnsafeAttributeValue = function _isUnsafeAttributeValue2(name, value) {
    if (SAFE_FOR_XML && regExpTest(ATTR_VALUE_BREAKOUT, value)) return true;
    return stringToLowerCase(name) === "attributename" && stringIndexOf(value, "href") !== -1;
  };
  const _sanitizeAttributes = function _sanitizeAttributes2(currentNode, root) {
    _executeHooks(hooks.beforeSanitizeAttributes, currentNode, null);
    if (_handleHookDetachedNode(currentNode, root)) return;
    const attributes = _readAttributes(currentNode);
    if (!attributes || _isClobbered(currentNode)) return;
    ALLOWED_ATTR = _forkSharedAllowlist(hooks.uponSanitizeAttribute, ALLOWED_ATTR, DEFAULT_ALLOWED_ATTR, SET_CONFIG_ALLOWED_ATTR);
    const hookEvent = {
      attrName: "",
      attrValue: "",
      keepAttr: true,
      allowedAttributes: ALLOWED_ATTR,
      forceKeepAttr: void 0
    };
    let l = attributes.length;
    const lcTag = transformCaseFunc(_readNodeName(currentNode));
    while (l--) {
      const attr = attributes[l];
      if (!attr) continue;
      const name = attr.name, namespaceURI = attr.namespaceURI, attrValue = attr.value;
      const lcName = transformCaseFunc(name);
      const initValue = attrValue;
      let value = name === "value" ? initValue : stringTrim(initValue);
      let recreatedNamedProp = false;
      hookEvent.attrName = lcName;
      hookEvent.attrValue = value;
      hookEvent.keepAttr = true;
      hookEvent.forceKeepAttr = void 0;
      _executeHooks(hooks.uponSanitizeAttribute, currentNode, hookEvent);
      value = hookEvent.attrValue;
      if (SANITIZE_NAMED_PROPS && (lcName === "id" || lcName === "name") && stringIndexOf(value, SANITIZE_NAMED_PROPS_PREFIX) !== 0) {
        _removeAttribute(name, currentNode, attr);
        value = SANITIZE_NAMED_PROPS_PREFIX + value;
        recreatedNamedProp = true;
      }
      if (_isUnsafeAttributeValue(name, value)) {
        _removeAttribute(name, currentNode, attr);
        continue;
      }
      if (hookEvent.forceKeepAttr) continue;
      if (!hookEvent.keepAttr) {
        _removeAttribute(name, currentNode, attr);
        continue;
      }
      if (!ALLOW_SELF_CLOSE_IN_ATTR && regExpTest(SELF_CLOSING_TAG, value)) {
        _removeAttribute(name, currentNode, attr);
        continue;
      }
      if (SAFE_FOR_TEMPLATES) value = _stripTemplateExpressions(value);
      if (!_isValidAttribute(lcTag, lcName, value)) {
        _removeAttribute(name, currentNode, attr);
        continue;
      }
      value = _applyTrustedTypesToAttribute(lcTag, lcName, namespaceURI, value);
      if (value !== initValue) {
        if (_setAttributeValue(currentNode, name, namespaceURI, value) && recreatedNamedProp) arrayPop(DOMPurify.removed);
      }
    }
    _executeHooks(hooks.afterSanitizeAttributes, currentNode, null);
    _handleHookDetachedNode(currentNode, root);
  };
  const _sanitizeNode = function _sanitizeNode2(node, root) {
    _sanitizeElements(node, root);
    _sanitizeAttributes(node, root);
    if (_isDocumentFragment(node.content)) _sanitizeShadowDOM2(node.content);
  };
  const _sanitizeShadowDOM2 = function _sanitizeShadowDOM(fragment) {
    let shadowNode = null;
    const shadowIterator = _createNodeIterator(fragment);
    _executeHooks(hooks.beforeSanitizeShadowDOM, fragment, null);
    while (shadowNode = shadowIterator.nextNode()) {
      _executeHooks(hooks.uponSanitizeShadowNode, shadowNode, null);
      _sanitizeNode(shadowNode, fragment);
      if (_readNodeType(shadowNode) === NODE_TYPE.element) {
        const innerSr = getShadowRoot(shadowNode);
        if (_isDocumentFragment(innerSr)) {
          _sanitizeAttachedShadowRoots(innerSr);
          _sanitizeShadowDOM2(innerSr);
        }
      }
    }
    if (SAFE_FOR_TEMPLATES) _scrubOwnCharacterData(fragment);
    _executeHooks(hooks.afterSanitizeShadowDOM, fragment, null);
  };
  const _sanitizeAttachedShadowRoots = function _sanitizeAttachedShadowRoots2(root) {
    const stack = [{
      node: root,
      shadow: null
    }];
    while (stack.length > 0) {
      const item = stack.pop();
      if (item.shadow) {
        _sanitizeShadowDOM2(item.shadow);
        continue;
      }
      const node = item.node;
      const isElement = _readNodeType(node) === NODE_TYPE.element;
      const childNodes = getChildNodes(node);
      if (childNodes) for (let i = childNodes.length - 1; i >= 0; --i) stack.push({
        node: childNodes[i],
        shadow: null
      });
      if (isElement) {
        const rootName = getNodeName ? getNodeName(node) : null;
        if (typeof rootName === "string" && transformCaseFunc(rootName) === "template") {
          const content = node.content;
          if (_isDocumentFragment(content)) stack.push({
            node: content,
            shadow: null
          });
        }
      }
      if (isElement) {
        const sr = getShadowRoot(node);
        if (_isDocumentFragment(sr)) stack.push({
          node: null,
          shadow: sr
        }, {
          node: sr,
          shadow: null
        });
      }
    }
  };
  const _sanitize = function _sanitize2(dirty) {
    let cfg = arguments.length > 1 && arguments[1] !== void 0 ? arguments[1] : {};
    let body = null;
    let importedNode = null;
    let currentNode = null;
    let returnNode = null;
    IS_EMPTY_INPUT = !dirty;
    if (IS_EMPTY_INPUT) dirty = "<!-->";
    if (typeof dirty !== "string" && !_isNode(dirty)) {
      dirty = stringifyValue(dirty);
      if (typeof dirty !== "string") throw typeErrorCreate("dirty is not a string, aborting");
    }
    if (!DOMPurify.isSupported) return dirty;
    if (SET_CONFIG) {
      ALLOWED_TAGS = SET_CONFIG_ALLOWED_TAGS;
      ALLOWED_ATTR = SET_CONFIG_ALLOWED_ATTR;
    } else _parseConfig(cfg);
    ACTIVE_CONFIG = CONFIG;
    DOMPurify.removed = [];
    const inPlace = IN_PLACE && typeof dirty !== "string" && _isNode(dirty);
    let inPlaceNodes = [];
    const outerVisited = IN_PLACE_VISITED;
    const outerReturns = IN_PLACE_RETURNS;
    if (inPlace) {
      _neutralizePatchLinkage(dirty);
      inPlaceNodes = _collectLiveNodes(dirty);
      const nn = _readNodeName(dirty);
      if (typeof nn === "string") {
        const tagName = transformCaseFunc(nn);
        if (!ALLOWED_TAGS[tagName] || FORBID_TAGS[tagName]) {
          _failClosed(dirty, inPlaceNodes);
          throw typeErrorCreate("root node is forbidden and cannot be sanitized in-place");
        }
      }
      if (_isClobbered(dirty)) {
        _failClosed(dirty, inPlaceNodes);
        throw typeErrorCreate("root node is clobbered and cannot be sanitized in-place");
      }
      IN_PLACE_VISITED = setCreate();
      IN_PLACE_RETURNS = mapCreate();
    } else if (_isNode(dirty)) {
      body = _initDocument("<!---->");
      importedNode = body.ownerDocument.importNode(dirty, true);
      if (importedNode.nodeType === NODE_TYPE.element && importedNode.nodeName === "BODY") body = importedNode;
      else if (importedNode.nodeName === "HTML") body = importedNode;
      else body.appendChild(importedNode);
      _sanitizeAttachedShadowRoots(body);
    } else {
      if (!RETURN_DOM && !SAFE_FOR_TEMPLATES && !WHOLE_DOCUMENT && dirty.indexOf("<") === -1) return _signOutput(dirty);
      body = _initDocument(dirty);
      if (!body) return RETURN_DOM ? null : RETURN_TRUSTED_TYPE ? emptyHTML : "";
    }
    if (body && FORCE_BODY) _forceRemove(body.firstChild);
    const walkRoot = inPlace ? dirty : body;
    try {
      if (inPlace) _sanitizeAttachedShadowRoots(dirty);
      const nodeIterator = _createNodeIterator(walkRoot);
      while (currentNode = nodeIterator.nextNode()) _sanitizeNode(currentNode, walkRoot);
      if (inPlace) _sanitizeUnvisitedNodes(dirty, inPlaceNodes);
    } catch (error) {
      if (inPlace) _failClosed(dirty, inPlaceNodes);
      throw error;
    } finally {
      IN_PLACE_VISITED = outerVisited;
      IN_PLACE_RETURNS = outerReturns;
    }
    if (inPlace) {
      if (_neutralizeDiscarded(dirty, inPlaceNodes)) throw typeErrorCreate("a node selected for removal could not be safely returned; refusing to sanitize in place");
      if (SAFE_FOR_TEMPLATES) _scrubTemplateExpressions2(dirty);
      return dirty;
    }
    if (RETURN_DOM) {
      if (SAFE_FOR_TEMPLATES) _scrubTemplateExpressions2(body);
      if (RETURN_DOM_FRAGMENT) {
        returnNode = createDocumentFragment.call(body.ownerDocument);
        while (body.firstChild) returnNode.appendChild(body.firstChild);
      } else returnNode = body;
      if (ALLOWED_ATTR.shadowroot || ALLOWED_ATTR.shadowrootmode) returnNode = importNode.call(originalDocument, returnNode, true);
      return returnNode;
    }
    if (SAFE_FOR_TEMPLATES) _scrubOwnCharacterData(body);
    let serializedHTML = WHOLE_DOCUMENT ? body.outerHTML : body.innerHTML;
    if (WHOLE_DOCUMENT && ALLOWED_TAGS["!doctype"] && body.ownerDocument && body.ownerDocument.doctype && body.ownerDocument.doctype.name && regExpTest(DOCTYPE_NAME, body.ownerDocument.doctype.name)) serializedHTML = "<!DOCTYPE " + body.ownerDocument.doctype.name + ">\n" + serializedHTML;
    return _signOutput(serializedHTML);
  };
  DOMPurify.sanitize = function(dirty) {
    let cfg = arguments.length > 1 && arguments[1] !== void 0 ? arguments[1] : {};
    const outerConfig = ACTIVE_CONFIG;
    const outerTags = ALLOWED_TAGS;
    const outerAttr = ALLOWED_ATTR;
    const outerRemoved = DOMPurify.removed;
    ACTIVE_CONFIG = null;
    try {
      return _sanitize(dirty, cfg);
    } finally {
      ACTIVE_CONFIG = outerConfig;
      if (outerConfig) {
        if (!SET_CONFIG) _parseConfig(outerConfig);
        ALLOWED_TAGS = outerTags;
        ALLOWED_ATTR = outerAttr;
        DOMPurify.removed = outerRemoved;
      }
    }
  };
  DOMPurify.setConfig = function() {
    let cfg = arguments.length > 0 && arguments[0] !== void 0 ? arguments[0] : {};
    _parseConfig(cfg);
    SET_CONFIG = true;
    SET_CONFIG_ALLOWED_TAGS = ALLOWED_TAGS;
    SET_CONFIG_ALLOWED_ATTR = ALLOWED_ATTR;
  };
  DOMPurify.clearConfig = function() {
    CONFIG = null;
    SET_CONFIG = false;
    SET_CONFIG_ALLOWED_TAGS = null;
    SET_CONFIG_ALLOWED_ATTR = null;
    trustedTypesPolicy = defaultTrustedTypesPolicy;
    emptyHTML = "";
  };
  DOMPurify.isValidAttribute = function(tag, attr, value) {
    if (!CONFIG) _parseConfig({});
    const lcTag = transformCaseFunc(tag);
    const lcName = transformCaseFunc(attr);
    if (typeof value === "string" && (_isUnsafeAttributeValue(attr, value) || !ALLOW_SELF_CLOSE_IN_ATTR && regExpTest(SELF_CLOSING_TAG, value))) return false;
    return _isValidAttribute(lcTag, lcName, value);
  };
  DOMPurify.addHook = function(entryPoint, hookFunction) {
    if (typeof hookFunction !== "function") return;
    if (!objectHasOwnProperty(hooks, entryPoint)) return;
    arrayPush(hooks[entryPoint], hookFunction);
  };
  DOMPurify.removeHook = function(entryPoint, hookFunction) {
    if (!objectHasOwnProperty(hooks, entryPoint)) return;
    if (hookFunction !== void 0) {
      const index = arrayLastIndexOf(hooks[entryPoint], hookFunction);
      return index === -1 ? void 0 : arraySplice(hooks[entryPoint], index, 1)[0];
    }
    return arrayPop(hooks[entryPoint]);
  };
  DOMPurify.removeHooks = function(entryPoint) {
    if (!objectHasOwnProperty(hooks, entryPoint)) return;
    hooks[entryPoint] = [];
  };
  DOMPurify.removeAllHooks = function() {
    hooks = _createHooksMap();
  };
  return DOMPurify;
}
var purify_default = createDOMPurify();
class DirectoryManager {
  constructor(goToPage, questionsChanged = async () => {
  }) {
    this.goToPage = goToPage;
    this.questionsChanged = questionsChanged;
  }
  file = null;
  revision = 0;
  index = null;
  timer = null;
  questionsRevision = 0;
  busy = false;
  requestedExercisePage = null;
  exerciseButtons = [];
  init() {
    window.addEventListener("beforeunload", () => this.clearFile());
    for (const id of ["btn-stop-book-processing", "btn-stop-exercise-processing"]) {
      document.getElementById(id)?.addEventListener("click", () => {
        const file = this.file;
        if (!file) return;
        void invoke("stop_book_processing", { fileId: file.id }).catch((error) => {
          if (this.file === file) this.setMessage(String(error));
        });
      });
    }
    document.getElementById("btn-rebuild-directory")?.addEventListener("click", () => {
      if (this.file) void this.loadFile(this.file, true);
    });
    document.getElementById("directory-heading")?.addEventListener("click", (event) => {
      const body = document.getElementById("directory-body");
      if (!body) return;
      body.hidden = !body.hidden;
      event.currentTarget.setAttribute("aria-expanded", String(!body.hidden));
    });
    document.getElementById("btn-open-directory-offset")?.addEventListener("click", () => {
      if (!this.canCalibrate() || this.busy) return;
      const error = document.getElementById("directory-offset-error");
      if (error) error.textContent = "";
      const input = document.getElementById("directory-offset");
      if (input) input.value = String(this.index?.page_offset ?? 0);
      document.getElementById("directory-offset-dialog")?.showModal();
    });
    document.getElementById("btn-cancel-directory-offset")?.addEventListener("click", () => this.closeOffsetDialog());
    document.getElementById("directory-offset-form")?.addEventListener("submit", (event) => {
      event.preventDefault();
      void this.saveOffset();
    });
    document.getElementById("directory-manual-form")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const input = document.getElementById("directory-start-page");
      if (!this.file || !input?.reportValidity() || this.busy) return;
      void this.loadFile(this.file, true, Number(input.value));
    });
    document.getElementById("btn-dismiss-directory-recovery")?.addEventListener("click", () => this.showRecovery(false));
  }
  clearFile() {
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = null;
    this.questionsRevision = 0;
    this.busy = false;
    this.requestedExercisePage = null;
    this.exerciseButtons = [];
    this.revision++;
    this.file = null;
    this.index = null;
    const panel = document.getElementById("book-directory");
    if (panel) panel.hidden = true;
    document.getElementById("directory-entries")?.replaceChildren();
    document.getElementById("exercise-directory-entries")?.replaceChildren();
    const exercises = document.getElementById("exercise-directory");
    if (exercises) {
      exercises.hidden = true;
      exercises.open = false;
    }
    this.closeOffsetDialog();
    this.setBusy(false);
    this.showRecovery(false);
    const stop = document.getElementById("btn-stop-book-processing");
    if (stop) stop.hidden = true;
    const stopExercise = document.getElementById("btn-stop-exercise-processing");
    if (stopExercise) stopExercise.hidden = true;
  }
  async loadFile(file, rebuild = false, startPage) {
    this.clearFile();
    if (file.file_type !== "pdf") return;
    this.file = file;
    const revision = this.revision;
    const panel = document.getElementById("book-directory");
    if (panel) panel.hidden = false;
    const exercises = document.getElementById("exercise-directory");
    if (exercises) exercises.hidden = false;
    this.setBusy(true);
    this.setMessage("正在自动查找目录并建立章节索引，不影响阅读...");
    try {
      const job = await invoke("start_book_processing", { fileId: file.id, rebuild, startPage });
      if (revision !== this.revision) return;
      await this.updateJob(job, revision);
    } catch (error) {
      if (revision !== this.revision) return;
      this.setMessage(`目录识别失败：${String(error)}。可点击重新识别。`);
      this.showRecovery(true);
      this.setBusy(false);
    }
  }
  async updateJob(job, revision) {
    if (!this.file || revision !== this.revision) return;
    const fileId = this.file.id;
    if (job.directory_ready && !this.index) {
      const index = await invoke("get_directory_index", { fileId });
      if (revision !== this.revision) return;
      this.index = index;
      this.render();
    }
    if (job.questions_revision > this.questionsRevision) {
      this.questionsRevision = job.questions_revision;
      const page = this.requestedExercisePage === job.exercise_page ? job.resolved_exercise_page ?? this.requestedExercisePage ?? void 0 : void 0;
      await this.questionsChanged(fileId, page);
      if (revision !== this.revision) return;
    }
    this.setBusy(job.running);
    this.setMessage(job.stage === "completed" && !job.running ? "" : job.message);
    if (!job.running && job.exercise_page == null) this.showRecovery(job.stage === "not_found" || job.stage === "error" || job.stage === "cancelled");
    if (!job.running) this.requestedExercisePage = null;
    const stop = document.getElementById("btn-stop-book-processing");
    if (stop) stop.hidden = !job.running || job.exercise_page != null;
    const stopExercise = document.getElementById("btn-stop-exercise-processing");
    if (stopExercise) stopExercise.hidden = !job.running || job.exercise_page == null;
    if (job.running) {
      this.timer = window.setTimeout(() => {
        void this.poll(revision);
      }, 1200);
    }
  }
  async poll(revision) {
    this.timer = null;
    if (!this.file || revision !== this.revision) return;
    try {
      const job = await invoke("get_book_processing_status", { fileId: this.file.id });
      if (revision !== this.revision) return;
      await this.updateJob(job, revision);
    } catch (error) {
      if (revision === this.revision) {
        this.setBusy(false);
        this.setMessage(`读取自动识别进度失败：${String(error)}`);
      }
    }
  }
  async saveOffset() {
    const file = this.file;
    const input = document.getElementById("directory-offset");
    if (!file || !input || !input.reportValidity()) return;
    const revision = this.revision;
    this.setBusy(true);
    try {
      const index = await invoke("set_directory_offset", { fileId: file.id, offset: Number(input.value) });
      if (revision !== this.revision) return;
      this.index = index;
      this.render();
      this.closeOffsetDialog();
      const job = await invoke("get_book_processing_status", { fileId: file.id });
      if (revision === this.revision) await this.updateJob(job, revision);
    } catch (error) {
      if (revision === this.revision) {
        const message = document.getElementById("directory-offset-error");
        if (message) message.textContent = `校正未保存：${String(error)}`;
      }
    } finally {
      if (revision === this.revision && this.timer === null) this.setBusy(false);
    }
  }
  closeOffsetDialog() {
    const dialog = document.getElementById("directory-offset-dialog");
    if (dialog?.open) dialog.close();
  }
  canCalibrate() {
    return Boolean(this.index && this.index.source !== "bookmarks" && this.index.entries.length);
  }
  async openExercises(entry) {
    if (!this.file || !entry.pdf_page || this.busy) return;
    const file = this.file;
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = null;
    const revision = ++this.revision;
    this.requestedExercisePage = entry.pdf_page;
    this.setBusy(true);
    this.setMessage("正在打开本节习题，首次识别后将自动缓存...");
    try {
      const job = await invoke("start_exercise_processing", { fileId: file.id, pageNumber: entry.pdf_page, discover: entry.discover || void 0 });
      if (revision !== this.revision) return;
      this.questionsRevision = 0;
      await this.updateJob(job, revision);
    } catch (error) {
      if (revision !== this.revision) return;
      this.requestedExercisePage = null;
      this.setBusy(false);
      this.setMessage(`本节习题打开失败：${String(error)}。可再次点击重试。`);
    }
  }
  showRecovery(visible) {
    const form = document.getElementById("directory-manual-form");
    if (form) form.hidden = !visible;
    const input = document.getElementById("directory-start-page");
    if (input && this.file) input.max = String(this.file.total_pages);
  }
  setMessage(message) {
    const status = document.getElementById("directory-status");
    if (status) status.textContent = message;
    const exercises = document.getElementById("exercise-directory-status");
    if (exercises) exercises.textContent = message;
  }
  setBusy(busy) {
    this.busy = busy;
    for (const button of this.exerciseButtons) button.disabled = busy;
    for (const id of ["btn-rebuild-directory", "btn-save-directory-offset", "btn-use-directory-page"]) {
      const button = document.getElementById(id);
      if (button) button.disabled = busy;
    }
    const calibrate = document.getElementById("btn-open-directory-offset");
    if (calibrate) calibrate.disabled = busy || !this.canCalibrate();
    document.getElementById("directory-status")?.setAttribute("aria-busy", String(busy));
    document.getElementById("exercise-directory-status")?.setAttribute("aria-busy", String(busy));
  }
  render() {
    const index = this.index;
    if (!index) return;
    this.setMessage(index.status === "ready" ? "" : index.message);
    const calibrate = document.getElementById("btn-open-directory-offset");
    if (calibrate) calibrate.disabled = this.busy || !this.canCalibrate();
    const input = document.getElementById("directory-offset");
    if (input) {
      input.value = String(index.page_offset ?? 0);
      input.min = String(-index.total_pages);
      input.max = String(index.total_pages);
    }
    const list = document.getElementById("directory-entries");
    if (!list) return;
    list.replaceChildren();
    const exerciseList = document.getElementById("exercise-directory-entries");
    exerciseList?.replaceChildren();
    const exercisePanel = document.getElementById("exercise-directory");
    if (exercisePanel) exercisePanel.hidden = false;
    this.exerciseButtons = [];
    const entries2 = index.entries.length ? index.entries : index.toc_pages.slice(0, 1).map((page) => ({
      title: "查看目录页",
      level: 1,
      printed_page: null,
      pdf_page: page
    }));
    const listedChapters = /* @__PURE__ */ new Set();
    let currentChapter;
    for (const entry of entries2) {
      if (entry.kind === "chapter" && entry.level === 1) currentChapter = entry;
      if (entry.kind === "exercise" && currentChapter) listedChapters.add(currentChapter);
    }
    const withFallback = entries2.flatMap((entry) => entry.kind === "chapter" && entry.level === 1 && !listedChapters.has(entry) ? [entry, { ...entry, kind: "exercise", discover: true }] : [entry]);
    let chapter = "";
    const exerciseOrdinals = /* @__PURE__ */ new Map();
    for (const entry of withFallback) {
      if (entry.kind === "chapter" && entry.level === 1) chapter = entry.title;
      const exercise = entry.kind === "exercise";
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "directory-entry";
      button.style.setProperty("--directory-level", String(Math.min(entry.level, 4)));
      const ordinal = exercise ? (exerciseOrdinals.get(chapter) ?? 0) + 1 : 0;
      if (exercise) exerciseOrdinals.set(chapter, ordinal);
      button.textContent = exercise && chapter ? `${chapter}${ordinal > 1 ? `（${ordinal}）` : ""}` : entry.title;
      button.disabled = entry.pdf_page === null;
      if (entry.kind === "exercise" && entry.pdf_page !== null) {
        button.title = entry.discover ? "目录未列出习题，点击在章末查找" : "打开本章习题";
        button.disabled = this.busy;
        this.exerciseButtons.push(button);
      }
      const file = this.file;
      button.addEventListener("click", () => {
        if (this.file !== file || !entry.pdf_page) return;
        if (entry.kind === "exercise") {
          void this.openExercises(entry);
          return;
        }
        this.requestedExercisePage = null;
        void this.goToPage(entry.pdf_page).catch((error) => {
          if (this.file === file) this.setMessage(`跳转失败：${String(error)}`);
        });
      });
      item.append(button);
      (exercise ? exerciseList : list)?.append(item);
    }
  }
}
function appendCitedText(target, text2, citations, open2) {
  const byId = new Map(citations.map((citation) => [citation.id, citation]));
  let cursor = 0;
  for (const match of text2.matchAll(/\[cite:(\d+)\]/g)) {
    target.append(document.createTextNode(text2.slice(cursor, match.index)));
    const citation = byId.get(Number(match[1]));
    if (citation) target.append(citationBadge(citation, open2));
    cursor = match.index + match[0].length;
  }
  target.append(document.createTextNode(text2.slice(cursor)));
}
function citationBadge(citation, open2) {
  const wrapper = document.createElement("span");
  wrapper.className = "textbook-citation";
  const badge = document.createElement("button");
  badge.type = "button";
  badge.className = "citation-badge";
  badge.textContent = `教材 · 第 ${citation.page} 页`;
  badge.setAttribute("aria-expanded", "false");
  badge.setAttribute("aria-label", `打开教材 PDF 第 ${citation.page} 页的引用`);
  const card = document.createElement("button");
  card.type = "button";
  card.className = "citation-card";
  card.hidden = true;
  const title = document.createElement("strong");
  title.textContent = `教材 · PDF 第 ${citation.page} 页`;
  const quote = document.createElement("span");
  quote.textContent = citation.quote;
  const action = document.createElement("small");
  action.textContent = citation.region ? "跳转到插图或原文区域 →" : "跳转到原文 →";
  card.append(title, quote, action);
  wrapper.append(badge, card);
  let hideTimer;
  const close = () => {
    window.clearTimeout(hideTimer);
    card.hidden = true;
    badge.setAttribute("aria-expanded", "false");
  };
  const show = () => {
    window.clearTimeout(hideTimer);
    if (!card.hidden) return;
    card.hidden = false;
    badge.setAttribute("aria-expanded", "true");
    const rect = badge.getBoundingClientRect();
    const gap = 6;
    const width = card.offsetWidth;
    const height = card.offsetHeight;
    card.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))}px`;
    const top = rect.bottom + gap + height <= window.innerHeight ? rect.bottom + gap : Math.max(8, rect.top - gap - height);
    card.style.top = `${top}px`;
  };
  const scheduleClose = () => {
    window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => {
      if (!wrapper.matches(":hover") && !wrapper.contains(document.activeElement)) close();
    }, 140);
  };
  wrapper.addEventListener("pointerenter", show);
  wrapper.addEventListener("pointerleave", scheduleClose);
  wrapper.addEventListener("focusin", show);
  wrapper.addEventListener("focusout", scheduleClose);
  wrapper.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      badge.focus();
      close();
      event.stopPropagation();
    }
  });
  const jump = () => {
    close();
    open2(citation);
  };
  badge.addEventListener("click", jump);
  card.addEventListener("click", jump);
  return wrapper;
}
function highlightQuote(root, quote) {
  const expected = quote.replace(/\s/g, "");
  if (!expected) return false;
  const positions = [];
  const characters = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    for (let offset = 0; offset < node.length; offset++) {
      const character = node.data.charAt(offset);
      if (/\s/.test(character)) continue;
      characters.push(character);
      positions.push({ node, offset });
    }
  }
  const start = characters.join("").indexOf(expected);
  if (start < 0) return false;
  let firstMark;
  for (let end = start + expected.length - 1; end >= start; ) {
    const last = positions[end];
    let first = end;
    while (first > start && positions[first - 1].node === last.node) first--;
    const from = positions[first].offset;
    const match = last.node.splitText(from);
    match.splitText(last.offset + 1 - from);
    const mark = document.createElement("mark");
    mark.className = "citation-highlight";
    match.replaceWith(mark);
    mark.append(match);
    firstMark = mark;
    end = first - 1;
  }
  firstMark?.scrollIntoView({ block: "center" });
  return true;
}
class PreviewManager {
  currentFile = null;
  currentPage = 0;
  totalPages = 0;
  mode = "source";
  markdownRequests = /* @__PURE__ */ new Map();
  markdownCache = /* @__PURE__ */ new Map();
  pdfPreview = new PDFPreview();
  citationRevision = 0;
  directory = new DirectoryManager((page) => this.goToPage(page), async (fileId, exercisePage) => {
    const manager = getQuestionManager();
    if (manager) await manager.loadQuestions(fileId, exercisePage);
  });
  async openCitation(fileId, citation) {
    const file = this.currentFile;
    const page = citation.page;
    if (file?.id !== fileId || !Number.isInteger(page) || page < 1 || page > this.totalPages) return;
    const revision = ++this.citationRevision;
    this.pdfPreview.cancelRender();
    this.currentPage = page;
    this.mode = citation.region ? "source" : "markdown";
    this.updateModeControls();
    this.updatePageControls();
    this.setCitationLocation(`教材引用 · PDF 第 ${page} 页`);
    const current = () => this.currentFile === file && this.currentPage === page && this.citationRevision === revision;
    try {
      if (citation.region) {
        await this.renderCurrentPage();
        if (!current()) return;
        if (this.pdfPreview.markRegion(document.getElementById("preview-content"), citation.region)) return;
      } else {
        const container = document.getElementById("preview-content");
        if (container) this.showLoading(container, "正在定位教材摘录…");
        const markdown = await invoke("get_citation_page_text", { fileId, pageNumber: page });
        if (!current()) return;
        this.markdownCache.set(page, this.normalizeLatex(markdown));
        await this.renderCurrentPage();
        if (!current()) return;
        const body = document.querySelector("#preview-content .markdown-body");
        if (body && highlightQuote(body, citation.quote)) return;
      }
      this.setCitationLocation(`已打开 PDF 第 ${page} 页，未能定位摘录`);
    } catch {
      if (current()) {
        this.mode = "source";
        this.updateModeControls();
        await this.renderCurrentPage();
        if (current()) this.setCitationLocation(`已打开 PDF 第 ${page} 页，未能定位摘录`);
      }
    }
  }
  setCitationLocation(text2 = "") {
    const location = document.getElementById("citation-location");
    if (location) {
      location.textContent = text2;
      location.hidden = !text2;
    }
  }
  clearCitation() {
    this.citationRevision++;
    this.setCitationLocation();
  }
  async init() {
    this.directory.init();
    window.addEventListener("beforeunload", () => {
      void this.pdfPreview.destroy().catch((error) => console.error("释放 PDF 失败:", error));
    });
    this.updatePageControls();
  }
  async loadFile(file) {
    this.clearCitation();
    const cleanup = this.pdfPreview.destroy();
    this.currentFile = file;
    this.currentPage = 1;
    this.totalPages = file.total_pages;
    this.markdownCache.clear();
    void this.directory.loadFile(file);
    this.updatePageControls();
    await cleanup;
    if (this.currentFile !== file) return;
    await this.renderCurrentPage();
  }
  async clearFile() {
    this.clearCitation();
    this.directory.clearFile();
    this.currentFile = null;
    this.currentPage = 0;
    this.totalPages = 0;
    this.markdownCache.clear();
    delete window.retryOCR;
    document.getElementById("preview-content")?.classList.remove("text-mode");
    this.showEmptyState();
    this.updatePageControls();
    await this.pdfPreview.destroy();
  }
  setMode(mode) {
    this.clearCitation();
    const previousMode = this.mode;
    this.pdfPreview.cancelRender();
    this.mode = mode;
    this.updateModeControls();
    if ((mode === "markdown" || mode === "code") && previousMode === "source") {
      this.renderCurrentPageWithOCR();
    } else {
      this.renderCurrentPage();
    }
  }
  toggleMarkdownMode() {
    if (this.mode !== "source" && !this.markdownPending()) this.setMode(this.mode === "markdown" ? "code" : "markdown");
  }
  updateModeControls() {
    const source = this.mode === "source";
    document.querySelectorAll(".tab-btn").forEach((button) => {
      button.classList.toggle("active", button.dataset.mode === (source ? "source" : "markdown"));
    });
    const toggle = document.getElementById("btn-toggle-markdown-mode");
    if (!toggle) return;
    toggle.hidden = source;
    this.updateMarkdownBusy();
    const code = this.mode === "code";
    toggle.title = code ? "切换到预览模式" : "切换到代码模式";
    toggle.setAttribute("aria-label", toggle.title);
    toggle.querySelector("i")?.setAttribute("class", code ? "bi bi-code-slash" : "bi bi-book");
  }
  markdownPending() {
    return this.currentFile !== null && this.markdownRequests.has(`${this.currentFile.id}:${this.currentPage}`);
  }
  updateMarkdownBusy() {
    const toggle = document.getElementById("btn-toggle-markdown-mode");
    if (toggle) toggle.disabled = this.markdownPending();
  }
  requestMarkdown(fileId, pageNumber) {
    const key = `${fileId}:${pageNumber}`;
    const pending = this.markdownRequests.get(key);
    if (pending) return pending;
    const request = invoke("convert_page_to_markdown", { fileId, pageNumber }).finally(() => {
      this.markdownRequests.delete(key);
      this.updateMarkdownBusy();
    });
    this.markdownRequests.set(key, request);
    this.updateMarkdownBusy();
    return request;
  }
  // 显示加载状态
  showLoading(container, message = "正在识别中，请稍候...", hint = "正在将文档转换为 Markdown 格式") {
    container.innerHTML = `
            <div class="loading-state">
                <div class="loading-spinner"></div>
                <p class="loading-text">${message}</p>
                <p class="loading-hint">${hint}</p>
            </div>
        `;
  }
  // 带 OCR 的页面渲染
  async renderCurrentPageWithOCR() {
    const container = document.getElementById("preview-content");
    if (!container || !this.currentFile) {
      this.showEmptyState();
      return;
    }
    const file = this.currentFile;
    const page = this.currentPage;
    if (this.markdownCache.has(this.currentPage)) {
      await this.renderCurrentPage();
      return;
    }
    this.showLoading(container, `正在识别第 ${this.currentPage} 页...`);
    try {
      const markdown = await this.requestMarkdown(file.id, page);
      if (this.currentFile !== file) return;
      this.markdownCache.set(page, markdown);
      await this.renderCurrentPage();
    } catch (error) {
      if (this.currentFile !== file) return;
      console.error("OCR 识别失败:", error);
      container.innerHTML = `
                <div class="empty-state error-state">
                    <i class="bi bi-exclamation-triangle"></i>
                    <p>识别失败</p>
                    <p class="text-muted">${error}</p>
                    <button class="btn btn-primary btn-sm mt-3" onclick="window.retryOCR && window.retryOCR()">
                        <i class="bi bi-arrow-clockwise"></i> 重试
                    </button>
                </div>
            `;
      window.retryOCR = () => this.renderCurrentPageWithOCR();
    }
  }
  updatePageControls() {
    this.updateMarkdownBusy();
    const prevBtn = document.getElementById("btn-prev-page");
    const nextBtn = document.getElementById("btn-next-page");
    const pageInput = document.getElementById("input-page");
    const totalPagesSpan = document.getElementById("total-pages");
    if (prevBtn) prevBtn.disabled = this.currentPage <= 1;
    if (nextBtn) nextBtn.disabled = this.currentPage >= this.totalPages;
    if (pageInput) {
      pageInput.disabled = !this.currentFile;
      pageInput.value = this.currentPage.toString();
      pageInput.max = this.totalPages.toString();
    }
    if (totalPagesSpan) totalPagesSpan.textContent = this.totalPages.toString();
  }
  async renderCurrentPage() {
    this.pdfPreview.cancelRender();
    const container = document.getElementById("preview-content");
    if (!container || !this.currentFile) {
      this.showEmptyState();
      return;
    }
    const file = this.currentFile;
    try {
      switch (this.mode) {
        case "source":
          await this.renderSourceMode(container);
          break;
        case "markdown":
          await this.renderMarkdownMode(container);
          break;
        case "code":
          await this.renderCodeMode(container);
          break;
      }
    } catch (error) {
      if (this.currentFile !== file) return;
      console.error("渲染页面失败:", error);
      container.innerHTML = `
                <div class="empty-state">
                    <i class="bi bi-exclamation-triangle"></i>
                    <p>加载失败</p>
                    <p class="text-muted">${error}</p>
                </div>
            `;
    }
  }
  async renderSourceMode(container) {
    if (!this.currentFile) return;
    const fileType = this.currentFile.file_type;
    if (fileType === "pdf") {
      await this.renderPDF(container);
    } else if (fileType === "txt") {
      await this.renderText(container);
    } else {
      container.innerHTML = `
                <div class="empty-state">
                    <i class="bi bi-file-earmark"></i>
                    <p>暂不支持预览此类型文件</p>
                    <p class="text-muted">请使用转换为 Markdown 功能</p>
                </div>
            `;
    }
  }
  async renderPDF(container) {
    if (!this.currentFile) return;
    container.classList.remove("text-mode");
    this.showLoading(container, `正在加载第 ${this.currentPage} 页...`, "正在加载文档，请稍候");
    await this.pdfPreview.render(container, this.currentFile.id, this.currentFile.size, this.currentPage, (totalPages) => {
      this.totalPages = totalPages;
      this.updatePageControls();
    });
  }
  async renderText(container) {
    if (!this.currentFile) return;
    const file = this.currentFile;
    const page = this.currentPage;
    const pageContent = await invoke("get_file_page", {
      fileId: file.id,
      pageNumber: page
    });
    if (this.currentFile !== file) return;
    container.innerHTML = `
            <div class="text-preview">${this.escapeHtml(pageContent.content)}</div>
        `;
    container.classList.add("text-mode");
  }
  async renderMarkdownMode(container) {
    if (!this.currentFile) return;
    const file = this.currentFile;
    const page = this.currentPage;
    let markdown = this.markdownCache.get(this.currentPage);
    if (!markdown) {
      this.showLoading(container, `正在识别第 ${this.currentPage} 页...`);
      try {
        markdown = await this.requestMarkdown(file.id, page);
        if (this.currentFile !== file) return;
        markdown = this.normalizeLatex(markdown);
        this.markdownCache.set(page, markdown);
      } catch (error) {
        if (this.currentFile !== file) return;
        console.error("OCR 识别失败:", error);
        container.innerHTML = `
                    <div class="empty-state error-state">
                        <i class="bi bi-exclamation-triangle"></i>
                        <p>识别失败</p>
                        <p class="text-muted">${error}</p>
                        <button class="btn btn-primary btn-sm mt-3" onclick="window.retryOCR && window.retryOCR()">
                            <i class="bi bi-arrow-clockwise"></i> 重试
                        </button>
                    </div>
                `;
        window.retryOCR = () => this.renderMarkdownMode(container);
        return;
      }
    }
    if (this.currentFile !== file || this.currentPage !== page || this.mode !== "markdown") return;
    const html2 = purify_default.sanitize(marked.parse(markdown), { USE_PROFILES: { html: true } });
    container.innerHTML = `<div class="markdown-body">${html2}</div>`;
    loadMarkdownFigures(container, file.id, page);
    container.classList.add("text-mode");
    if (typeof renderMathInElement !== "undefined") {
      renderMathInElement(container, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "$", right: "$", display: false },
          { left: "\\[", right: "\\]", display: true },
          { left: "\\(", right: "\\)", display: false }
        ],
        throwOnError: false
      });
    }
  }
  // LaTeX 规范化处理
  normalizeLatex(markdown) {
    let result = markdown;
    const blockEnvs = ["aligned", "equation", "gather", "align", "split", "cases", "matrix", "pmatrix", "bmatrix", "vmatrix", "array"];
    for (const env of blockEnvs) {
      const blockRegex = new RegExp(
        `\\\\begin\\{${env}\\}([\\s\\S]*?)\\\\end\\{${env}\\}`,
        "g"
      );
      result = result.replace(blockRegex, (match) => {
        const beforeMatch = result.substring(0, result.indexOf(match));
        const lastDollarIndex = beforeMatch.lastIndexOf("$$");
        const isWrapped = lastDollarIndex !== -1 && beforeMatch.substring(lastDollarIndex).match(/\$\$\s*$/);
        if (!isWrapped) {
          let fixed = match.replace(/\\\\\s*\n?\s*/g, "\\\\\n");
          return `
$$
${fixed}
$$
`;
        }
        return match;
      });
    }
    result = result.replace(/\$\$\s*\$\$/g, "$$");
    result = result.replace(/\$\$\n\$\$/g, "$$");
    result = result.replace(/\\\\\\\\/g, "\\\\");
    result = result.replace(/(\$[^$]+)。([^$]*\$)/g, "$1.$2");
    result = result.replace(/(\$[^$]+)，([^$]*\$)/g, "$1,$2");
    result = result.replace(/(\$[^$]+)％([^$]*\$)/g, "$1\\%$2");
    result = result.replace(/([^\n\s])\$\$/g, "$1\n$$");
    result = result.replace(/\$\$([^\n\s$])/g, "$$\n$1");
    result = result.replace(
      /\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\$(?:\\.|[^$\\\n])+\$/g,
      (math) => math.replace(/(\d)[%％]/g, "$1\\%")
    );
    result = result.replace(/\n{3,}/g, "\n\n");
    result = result.replace(/\\times(\d)/g, "\\times $1");
    result = result.replace(/(\d)\\times/g, "$1 \\times");
    result = result.replace(/\s*&\s*=/g, " &= ");
    result = result.replace(/\s*&\s*</g, " &< ");
    result = result.replace(/\s*&\s*>/g, " &> ");
    return result;
  }
  async renderCodeMode(container) {
    if (!this.currentFile) return;
    const file = this.currentFile;
    const page = this.currentPage;
    let markdown = this.markdownCache.get(this.currentPage);
    if (!markdown) {
      this.showLoading(container, `正在识别第 ${this.currentPage} 页...`);
      try {
        markdown = await this.requestMarkdown(file.id, page);
        if (this.currentFile !== file) return;
        markdown = this.normalizeLatex(markdown);
        this.markdownCache.set(page, markdown);
      } catch (error) {
        if (this.currentFile !== file) return;
        console.error("OCR 识别失败:", error);
        container.innerHTML = `
                    <div class="empty-state error-state">
                        <i class="bi bi-exclamation-triangle"></i>
                        <p>识别失败</p>
                        <p class="text-muted">${error}</p>
                        <button class="btn btn-primary btn-sm mt-3" onclick="window.retryOCR && window.retryOCR()">
                            <i class="bi bi-arrow-clockwise"></i> 重试
                        </button>
                    </div>
                `;
        window.retryOCR = () => this.renderCodeMode(container);
        return;
      }
    }
    container.innerHTML = `<pre class="code-view">${this.escapeHtml(markdown)}</pre>`;
    container.classList.add("text-mode");
  }
  showEmptyState() {
    const container = document.getElementById("preview-content");
    if (container) {
      container.innerHTML = `
                <div class="empty-state">
                    <i class="bi bi-file-earmark-richtext"></i>
                    <p>选择左侧文件进行预览</p>
                </div>
            `;
    }
  }
  async prevPage() {
    if (this.currentPage > 1) {
      this.clearCitation();
      this.currentPage--;
      this.updatePageControls();
      if ((this.mode === "markdown" || this.mode === "code") && !this.markdownCache.has(this.currentPage)) {
        await this.renderCurrentPageWithOCR();
      } else {
        await this.renderCurrentPage();
      }
    }
  }
  async nextPage() {
    if (this.currentPage < this.totalPages) {
      this.clearCitation();
      this.currentPage++;
      this.updatePageControls();
      if ((this.mode === "markdown" || this.mode === "code") && !this.markdownCache.has(this.currentPage)) {
        await this.renderCurrentPageWithOCR();
      } else {
        await this.renderCurrentPage();
      }
    }
  }
  async goToPage(page) {
    if (page >= 1 && page <= this.totalPages) {
      this.currentPage = page;
      this.clearCitation();
      this.updatePageControls();
      if ((this.mode === "markdown" || this.mode === "code") && !this.markdownCache.has(this.currentPage)) {
        await this.renderCurrentPageWithOCR();
      } else {
        await this.renderCurrentPage();
      }
    }
  }
  getCurrentPage() {
    return this.currentPage;
  }
  getTotalPages() {
    return this.totalPages;
  }
  // 清除当前页面缓存并重新识别
  async refreshCurrentPage() {
    if (!this.currentFile) return;
    const file = this.currentFile;
    const container = document.getElementById("preview-content");
    if (!container) return;
    this.markdownCache.delete(this.currentPage);
    try {
      await invoke("clear_markdown_cache", {
        fileId: this.currentFile.id,
        pageNumber: this.currentPage
      });
    } catch (error) {
      console.error("清除缓存失败:", error);
    }
    if (this.currentFile !== file) return;
    if (this.mode === "markdown" || this.mode === "code") {
      await this.renderCurrentPageWithOCR();
    } else {
      await this.renderCurrentPage();
    }
  }
  // 清除所有页面缓存
  async clearAllCache() {
    if (!this.currentFile) return;
    this.markdownCache.clear();
    try {
      await invoke("clear_markdown_cache", {
        fileId: this.currentFile.id,
        pageNumber: null
      });
    } catch (error) {
      console.error("清除缓存失败:", error);
    }
  }
  escapeHtml(text2) {
    const div = document.createElement("div");
    div.textContent = text2;
    return div.innerHTML;
  }
}
let modifierEnter = false;
function shortcutHint() {
  return modifierEnter ? "Ctrl / ⌘ + Enter 发送" : "Enter 发送 · Shift + Enter 换行";
}
function configureChatShortcut(value) {
  modifierEnter = value;
  const hint = document.getElementById("question-chat-shortcut");
  if (hint) hint.textContent = shortcutHint();
}
class QuestionChat {
  constructor(openCitation = () => {
  }) {
    this.openCitation = openCitation;
  }
  question = null;
  revision = 0;
  sending = /* @__PURE__ */ new Set();
  drafts = /* @__PURE__ */ new Map();
  clear() {
    this.revision++;
    this.question = null;
    this.drafts.clear();
  }
  async mount(question) {
    this.question = question;
    const revision = ++this.revision;
    const host = document.getElementById("question-conversation");
    if (!host) return;
    const composer = document.getElementById("question-composer");
    host.innerHTML = `
            <div id="question-chat-messages" class="question-chat-messages" role="log" aria-label="本题对话记录"></div>
            `;
    const inputMarkup = `
            <p id="question-chat-status" role="status">正在读取本题会话...</p>
            <form id="question-chat-form">
                <label class="visually-hidden" for="question-chat-input">向本题助手提问</label>
                <textarea id="question-chat-input" rows="2" maxlength="16000" required placeholder="输入对这道题的疑问" aria-describedby="question-chat-shortcut"></textarea>
                <div class="question-chat-actions"><small id="question-chat-shortcut">${shortcutHint()}</small><button type="submit" id="btn-send-question-message" class="btn btn-primary">发送</button></div>
            </form>`;
    if (composer) composer.innerHTML = inputMarkup;
    const input = document.getElementById("question-chat-input");
    if (input) {
      input.value = this.drafts.get(question.id) || "";
      input.addEventListener("input", () => this.drafts.set(question.id, input.value));
      input.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" || event.isComposing || event.keyCode === 229 || event.shiftKey || event.altKey) return;
        if (modifierEnter === Boolean(event.ctrlKey || event.metaKey)) {
          event.preventDefault();
          document.getElementById("question-chat-form")?.requestSubmit();
        }
      });
    }
    document.getElementById("question-chat-form")?.addEventListener("submit", (event) => {
      event.preventDefault();
      void this.send(question);
    });
    this.setSending(this.sending.has(question.id));
    try {
      const conversation = await invoke("get_question_conversation", { fileId: question.file_id, questionId: question.id });
      if (revision !== this.revision) return;
      this.render(conversation);
      this.setStatus(this.sending.has(question.id) ? "正在等待模型回复..." : "");
    } catch (error) {
      if (revision === this.revision) this.setStatus(`读取会话失败：${String(error)}`, "error");
    }
  }
  async send(question) {
    if (this.sending.has(question.id) || this.question?.id !== question.id) return;
    const input = document.getElementById("question-chat-input");
    if (!input || !input.value.trim()) return;
    const text2 = input.value;
    this.drafts.set(question.id, text2);
    this.sending.add(question.id);
    this.setSending(true);
    this.setStatus("正在等待模型回复...");
    try {
      const conversation = await invoke("send_question_message", { fileId: question.file_id, questionId: question.id, text: text2 });
      this.drafts.delete(question.id);
      if (this.question?.id !== question.id) return;
      this.revision++;
      this.render(conversation);
      const currentInput = document.getElementById("question-chat-input");
      if (currentInput) currentInput.value = "";
      this.setStatus("回复已保存。", "success");
    } catch (error) {
      if (this.question?.id === question.id) this.setStatus(`发送失败：${String(error)}。输入内容已保留。`, "error");
    } finally {
      this.sending.delete(question.id);
      if (this.question?.id === question.id) this.setSending(false);
    }
  }
  setSending(sending) {
    const button = document.getElementById("btn-send-question-message");
    if (button) {
      button.disabled = sending;
      button.textContent = sending ? "正在回复..." : "发送";
    }
  }
  setStatus(message, tone = "system") {
    const status = document.getElementById("question-chat-status");
    if (status) {
      status.textContent = message;
      status.setAttribute?.("data-tone", tone);
    }
  }
  render(conversation) {
    const messages = document.getElementById("question-chat-messages");
    if (!messages) return;
    messages.replaceChildren();
    for (const [position, message] of conversation.messages.entries()) {
      const bubble = document.createElement("div");
      bubble.className = `question-chat-message ${message.role === "user" ? "from-user" : "from-assistant"}`;
      const label = document.createElement("strong");
      label.textContent = message.role === "user" ? "你" : "助手";
      const content = document.createElement("div");
      if (message.role === "assistant" && (conversation.citations?.[position] || /\[cite:\d+\]/.test(message.content))) {
        appendCitedText(content, message.content, conversation.citations?.[position] ?? [], (citation) => this.openCitation(conversation.file_id, citation));
      } else {
        content.textContent = message.content;
      }
      bubble.append(label, content);
      messages.append(bubble);
    }
    if (typeof renderMathInElement !== "undefined") renderMathInElement(messages, {
      delimiters: [
        { left: "$$", right: "$$", display: true },
        { left: "$", right: "$", display: false },
        { left: "\\[", right: "\\]", display: true },
        { left: "\\(", right: "\\)", display: false }
      ],
      throwOnError: false
    });
    const reading = messages.closest?.(".question-reading");
    if (reading && conversation.messages.length) reading.scrollTop = reading.scrollHeight;
  }
}
const optionMarker = /(^|[\s：:；;。？！?!）)])(?:[（(]\s*([A-HＡ-Ｈ])\s*[）)]|([A-HＡ-Ｈ])[.．、)）])/gu;
function layoutChoiceOptions(stem) {
  const markers = [];
  for (const paragraph of stem.querySelectorAll("p")) {
    const runs = [];
    let value = "";
    const visit = (node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const text2 = node;
        runs.push({ node: text2, start: value.length });
        value += text2.data.replace(/[\r\n]/g, " ");
        return;
      }
      if (node instanceof Element && node.matches("br, pre, code, .katex")) {
        value += node.matches("br") ? "\n" : "…";
        return;
      }
      node.childNodes.forEach(visit);
    };
    visit(paragraph);
    for (const match of value.matchAll(optionMarker)) {
      const position = match.index + match[1].length;
      const run = runs.find(({ node, start }) => position >= start && position < start + node.length);
      if (!run) continue;
      const before = value.slice(value.lastIndexOf("\n", position - 1) + 1, position);
      markers.push({
        label: (match[2] ?? match[3]).normalize("NFKC"),
        node: run.node,
        offset: position - run.start,
        needsBreak: before.trim().length > 0,
        paragraph: value.slice(0, position).trim() ? void 0 : paragraph
      });
    }
  }
  const breaks = [];
  let sequence = [];
  const closeSequence = () => {
    if (sequence.length >= 2) breaks.push(...sequence);
    sequence = [];
  };
  for (const marker of markers) {
    if (marker.label === "A") {
      closeSequence();
      sequence.push(marker);
    } else if (sequence.length && marker.label.charCodeAt(0) === 65 + sequence.length) {
      sequence.push(marker);
    }
  }
  closeSequence();
  for (const marker of breaks.reverse()) {
    marker.paragraph?.classList.add("choice-options");
    if (marker.needsBreak) marker.node.splitText(marker.offset).before(document.createElement("br"));
  }
}
class QuestionManager {
  questions = [];
  currentIndex = 0;
  currentFileId = null;
  analysisTimer = null;
  showingAnswer = false;
  extracting = false;
  loadRevision = 0;
  chat;
  constructor(openCitation) {
    this.chat = new QuestionChat(openCitation);
  }
  async init() {
  }
  clearFile() {
    this.chat.clear();
    this.loadRevision++;
    this.currentFileId = null;
    this.questions = [];
    this.currentIndex = 0;
    this.showingAnswer = false;
    this.stopProgressPolling();
    this.hideProgress();
    this.renderQuestions();
  }
  async loadQuestions(fileId, exercisePage) {
    const revision = ++this.loadRevision;
    const previous = this.currentFileId === fileId ? this.getCurrentQuestion() : null;
    if (this.currentFileId !== fileId) {
      this.chat.clear();
      this.questions = [];
      this.currentIndex = 0;
      this.hideProgress();
      this.renderQuestions();
    }
    this.currentFileId = fileId;
    try {
      const questions = await invoke("get_questions", { fileId });
      if (revision !== this.loadRevision) return;
      this.questions = questions.sort((a, b) => a.page_number - b.page_number);
      const selected = exercisePage !== void 0 ? this.questions.findIndex((question) => question.page_number >= exercisePage) : previous ? this.questions.findIndex((question) => question.id === previous.id) : -1;
      this.currentIndex = Math.max(selected, 0);
      const preserve = selected >= 0 && JSON.stringify(previous) === JSON.stringify(this.questions[selected]);
      this.renderQuestions(preserve);
    } catch (error) {
      if (revision !== this.loadRevision) return;
      console.error("加载题目失败:", error);
      this.renderEmptyState();
    }
  }
  async extractCurrentPage(fileId, pageNumber) {
    if (this.extracting) return;
    this.extracting = true;
    const button = document.getElementById("btn-start-analysis");
    if (button) button.disabled = true;
    this.showProgress();
    this.setExtractionStatus(`正在提取第 ${pageNumber} 页的题目，请稍候...`, false);
    try {
      const questions = await invoke("extract_page_questions", { fileId, pageNumber });
      if (this.currentFileId !== fileId) return;
      this.loadRevision++;
      this.questions = questions.sort((a, b) => a.page_number - b.page_number);
      const firstIndex = this.questions.findIndex((question) => question.page_number === pageNumber);
      this.currentIndex = Math.max(firstIndex, 0);
      this.renderQuestions();
      const count = this.questions.filter((question) => question.page_number === pageNumber).length;
      this.showProgress();
      this.setExtractionStatus(`第 ${pageNumber} 页提取完成，${count} 道题目已自动保存`, true);
    } catch (error) {
      console.error("提取当前页题目失败:", error);
      if (this.currentFileId === fileId) {
        this.setExtractionStatus(`第 ${pageNumber} 页提取失败：${String(error)}。原题库已保留。`, false);
      }
    } finally {
      this.extracting = false;
      if (button) button.disabled = false;
    }
  }
  setExtractionStatus(message, completed) {
    const text2 = document.getElementById("progress-text");
    if (text2) {
      text2.setAttribute("role", "status");
      text2.textContent = message;
    }
    const bar = document.querySelector(".progress-bar");
    if (bar) {
      bar.style.width = completed ? "100%" : "0%";
      bar.setAttribute("aria-valuenow", completed ? "100" : "0");
    }
  }
  async startAnalysis(fileId) {
    this.currentFileId = fileId;
    try {
      await invoke("start_analysis", { fileId });
      this.showProgress();
      this.startProgressPolling();
    } catch (error) {
      console.error("开始分析失败:", error);
    }
  }
  async stopAnalysis() {
    if (!this.currentFileId) return;
    try {
      await invoke("stop_analysis", { fileId: this.currentFileId });
      this.stopProgressPolling();
    } catch (error) {
      console.error("停止分析失败:", error);
    }
  }
  startProgressPolling() {
    this.stopProgressPolling();
    this.analysisTimer = window.setInterval(async () => {
      if (!this.currentFileId) return;
      const fileId = this.currentFileId;
      const revision = this.loadRevision;
      try {
        const progress = await invoke("get_analysis_progress", {
          fileId
        });
        if (revision !== this.loadRevision || this.currentFileId !== fileId) return;
        this.updateProgress(progress);
        if (progress.status === "completed" || progress.status === "error" || progress.status === "stopped") {
          this.stopProgressPolling();
          await this.loadQuestions(this.currentFileId);
        }
      } catch (error) {
        console.error("获取进度失败:", error);
      }
    }, 1e3);
  }
  stopProgressPolling() {
    if (this.analysisTimer !== null) {
      window.clearInterval(this.analysisTimer);
      this.analysisTimer = null;
    }
  }
  showProgress() {
    const progressDiv = document.getElementById("analysis-progress");
    if (progressDiv) {
      progressDiv.style.display = "block";
    }
  }
  hideProgress() {
    const progressDiv = document.getElementById("analysis-progress");
    if (progressDiv) {
      progressDiv.style.display = "none";
    }
  }
  updateProgress(progress) {
    const progressBar = document.querySelector(".progress-bar");
    const progressText = document.getElementById("progress-text");
    if (progressBar && progress.total_pages > 0) {
      const percent = progress.current_page / progress.total_pages * 100;
      progressBar.style.width = `${percent}%`;
    }
    if (progressText) {
      progressText.textContent = `${progress.message} (已发现 ${progress.questions_found} 道题目)`;
    }
    const countSpan = document.getElementById("question-count");
    if (countSpan) {
      countSpan.textContent = `${progress.questions_found} 题`;
    }
  }
  renderQuestions(preserveCurrent = false) {
    const countSpan = document.getElementById("question-count");
    if (countSpan) countSpan.textContent = `${this.questions.length} 题`;
    if (this.questions.length === 0) {
      this.chat.clear();
      this.renderEmptyState();
      return;
    }
    if (countSpan) {
      countSpan.textContent = `${this.questions.length} 题`;
    }
    if (!preserveCurrent) this.renderCurrentQuestion();
    this.updateQuestionNavigation();
  }
  renderCurrentQuestion() {
    const container = document.getElementById("question-panel");
    if (!container || this.questions.length === 0) return;
    const question = this.questions[this.currentIndex];
    this.showingAnswer = false;
    container.innerHTML = purify_default.sanitize(`
            <div class="question-card">
                <aside class="question-stem" aria-label="题干">
                <div class="question-stem-scroll">
                <h3 class="question-chapter" id="question-chapter"></h3>
                <div class="question-content" id="question-text">
                    ${marked.parse(question.question_text)}
                </div>
                


                ${question.answer || question.analysis ? `<button class="btn btn-outline-success btn-show-answer" id="btn-show-answer">
                    <i class="bi bi-eye"></i> 显示解析
                </button>` : ""}
                
                <div class="question-answer" id="question-answer" style="display: none;">
                    <div class="question-answer-header">
                        <i class="bi bi-check-circle"></i> 答案
                    </div>
                    <div id="answer-text">${marked.parse(question.answer)}</div>
                </div>
                
                ${question.analysis ? `
                    <div class="question-analysis" id="question-analysis" style="display: none;">
                        <div class="question-analysis-header">
                            <i class="bi bi-lightbulb"></i> 详细解析
                        </div>
                        <div id="analysis-text">${marked.parse(question.analysis)}</div>
                    </div>
                ` : ""}
                </div>
                <nav class="question-navigation" id="question-navigation" aria-label="本章题目">
                    <button type="button" class="btn btn-sm btn-outline-secondary" id="btn-prev-question"><i class="bi bi-chevron-left"></i> 上一题</button>
                    <span class="question-index" id="question-index" aria-live="polite"></span>
                    <button type="button" class="btn btn-sm btn-outline-secondary" id="btn-next-question">下一题 <i class="bi bi-chevron-right"></i></button>
                </nav>
                </aside>
                <div class="question-discussion">
                    <div class="question-reading"><section class="question-conversation" id="question-conversation" aria-label="本题独立会话"></section></div>
                    <div class="question-composer" id="question-composer"></div>
                </div>
            </div>
        `, { USE_PROFILES: { html: true } });
    const title = document.getElementById("question-chapter");
    if (title) title.textContent = question.chapter || "习题";
    document.getElementById("btn-prev-question")?.addEventListener("click", () => this.prevQuestion());
    document.getElementById("btn-next-question")?.addEventListener("click", () => this.nextQuestion());
    const showAnswerBtn = document.getElementById("btn-show-answer");
    showAnswerBtn?.addEventListener("click", () => {
      this.toggleAnswer();
    });
    this.renderMath(container);
    const stem = document.getElementById("question-text");
    if (stem) layoutChoiceOptions(stem);
    loadMarkdownFigures(container, question.file_id, question.page_number);
    void this.chat.mount(question);
  }
  toggleAnswer() {
    const answerDiv = document.getElementById("question-answer");
    const analysisDiv = document.getElementById("question-analysis");
    const btn = document.getElementById("btn-show-answer");
    if (this.showingAnswer) {
      if (answerDiv) answerDiv.style.display = "none";
      if (analysisDiv) analysisDiv.style.display = "none";
      if (btn) {
        btn.innerHTML = '<i class="bi bi-eye"></i> 显示解析';
      }
    } else {
      if (answerDiv) answerDiv.style.display = "block";
      if (analysisDiv) analysisDiv.style.display = "block";
      if (btn) {
        btn.innerHTML = '<i class="bi bi-eye-slash"></i> 隐藏解析';
      }
    }
    this.showingAnswer = !this.showingAnswer;
  }
  renderMath(container) {
    if (typeof renderMathInElement !== "undefined") {
      renderMathInElement(container, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "$", right: "$", display: false },
          { left: "\\[", right: "\\]", display: true },
          { left: "\\(", right: "\\)", display: false }
        ],
        throwOnError: false
      });
    }
  }
  chapterQuestionIndexes() {
    const current = this.getCurrentQuestion();
    return current ? this.questions.flatMap((question, index) => question.chapter === current.chapter ? [index] : []) : [];
  }
  updateQuestionNavigation() {
    const indexes = this.chapterQuestionIndexes();
    const position = indexes.indexOf(this.currentIndex);
    const indexSpan = document.getElementById("question-index");
    const prevBtn = document.getElementById("btn-prev-question");
    const nextBtn = document.getElementById("btn-next-question");
    if (indexSpan) indexSpan.textContent = `${position + 1} / ${indexes.length}`;
    if (prevBtn) prevBtn.disabled = position <= 0;
    if (nextBtn) nextBtn.disabled = position >= indexes.length - 1;
  }
  renderEmptyState() {
    const container = document.getElementById("question-panel");
    if (container) {
      container.innerHTML = `
                <div class="empty-state">
                    <i class="bi bi-journal-text"></i>
                    <p>暂无题目</p>
                    <p class="text-muted">展开习题索引，选择要练习的章节</p>
                </div>
            `;
    }
  }
  prevQuestion() {
    this.moveQuestion(-1);
  }
  nextQuestion() {
    this.moveQuestion(1);
  }
  moveQuestion(step) {
    const indexes = this.chapterQuestionIndexes();
    const next = indexes[indexes.indexOf(this.currentIndex) + step];
    if (next === void 0) return;
    this.currentIndex = next;
    this.renderCurrentQuestion();
    this.updateQuestionNavigation();
  }
  getQuestions() {
    return this.questions;
  }
  getCurrentQuestion() {
    return this.questions[this.currentIndex] || null;
  }
}
class LocalOcrManager {
  constructor(configChanged) {
    this.configChanged = configChanged;
  }
  timer = null;
  visible = false;
  revision = 0;
  busy = false;
  error = "";
  lastStatus = null;
  testFileId = null;
  init() {
    document.getElementById("btn-deploy-local-ocr")?.addEventListener("click", () => void this.action("deploy_local_ocr"));
    document.getElementById("btn-cancel-local-ocr")?.addEventListener("click", () => void this.action("cancel_local_ocr_deploy"));
    document.getElementById("btn-stop-local-ocr")?.addEventListener("click", () => void this.action("stop_local_ocr"));
    document.getElementById("btn-check-local-ocr")?.addEventListener("click", () => void this.refresh());
    document.getElementById("toggle-local-ocr")?.addEventListener("change", (event) => {
      void this.action("enable_local_ocr", { enabled: event.target.checked });
    });
    document.getElementById("btn-test-local-ocr")?.addEventListener("click", () => void this.testCurrentPage());
    window.addEventListener("beforeunload", () => this.setVisible(false));
  }
  setVisible(visible) {
    this.visible = visible;
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = null;
    if (visible) void this.refresh();
    else this.revision++;
  }
  async refresh() {
    const revision = ++this.revision;
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = null;
    try {
      const status = await invoke("get_local_ocr_status");
      if (revision !== this.revision) return;
      const wasEnabled = this.lastStatus?.enabled;
      this.lastStatus = status;
      this.render(status);
      if (wasEnabled !== void 0 && wasEnabled !== status.enabled) await this.configChanged();
    } catch (error) {
      if (revision === this.revision) this.setText("local-ocr-status", `检测失败：${String(error)}`);
    } finally {
      if (revision === this.revision && this.visible) {
        this.timer = window.setTimeout(() => {
          const modal = document.getElementById("settings-modal");
          if (modal?.style.display === "none") {
            this.setVisible(false);
            return;
          }
          void this.refresh();
        }, 1500);
      }
    }
  }
  async action(command, args) {
    if (this.busy && command !== "stop_local_ocr" && command !== "cancel_local_ocr_deploy") return;
    this.error = "";
    this.busy = true;
    if (this.lastStatus) this.render(this.lastStatus);
    try {
      await invoke(command, args);
      if (command === "enable_local_ocr") await this.configChanged();
    } catch (error) {
      this.error = String(error);
    } finally {
      this.busy = false;
      await this.refresh();
    }
  }
  async testCurrentPage() {
    const file = getFileManager().getCurrentFile();
    if (!file || file.file_type !== "pdf") return;
    this.busy = true;
    this.error = "";
    const pageNumber = getPreviewManager().getCurrentPage();
    this.testFileId = file.id;
    const oldOutput = document.getElementById("local-ocr-test-output");
    if (oldOutput) oldOutput.hidden = true;
    this.setText("local-ocr-test-status", `正在识别“${file.display_name}”的第 ${pageNumber} 页...`);
    if (this.lastStatus) this.render(this.lastStatus);
    try {
      const text2 = await invoke("test_local_ocr", { fileId: file.id, pageNumber });
      if (getFileManager().getCurrentFile()?.id !== file.id) return;
      this.setText("local-ocr-test-result", text2);
      const output = document.getElementById("local-ocr-test-output");
      if (output) {
        output.hidden = false;
        output.open = true;
      }
      this.setText("local-ocr-test-status", `第 ${pageNumber} 页识别完成，结果如下。`);
    } catch (error) {
      if (getFileManager().getCurrentFile()?.id === file.id) this.setText("local-ocr-test-status", `识别失败：${String(error)}`);
    } finally {
      this.busy = false;
      await this.refresh();
    }
  }
  setText(id, text2) {
    const element = document.getElementById(id);
    if (element) element.textContent = text2;
  }
  render(status) {
    if (this.testFileId && getFileManager()?.getCurrentFile()?.id !== this.testFileId) {
      this.testFileId = null;
      this.setText("local-ocr-test-status", "");
      this.setText("local-ocr-test-result", "");
      const output = document.getElementById("local-ocr-test-output");
      if (output) output.hidden = true;
    }
    const deploying = status.progress.deploying;
    this.setText("local-ocr-hardware", `显卡 / 总显存 / 当前空闲：${status.gpu}`);
    this.setText("local-ocr-directory", status.directory);
    this.setText("local-ocr-status", this.error || status.progress.message || (status.installed ? status.running ? "模型正在运行；可释放显存，下一次识别时自动加载。" : "已部署，识别时按需加载。" : "尚未部署。首次需要联网下载数 GB 文件，部署完成后可离线识别。"));
    const failed = Boolean(this.error) || status.progress.stage === "error";
    const badge = document.getElementById("local-ocr-badge");
    if (badge) {
      badge.textContent = failed ? "异常" : deploying ? "部署中" : status.installed ? status.running ? "运行中" : status.enabled ? "已就绪" : "未启用" : "未部署";
      badge.setAttribute?.("data-tone", failed ? "error" : deploying ? "system" : status.running || status.installed && status.enabled ? "normal" : "inactive");
    }
    const disable = (id, disabled) => {
      const button = document.getElementById(id);
      if (button) button.disabled = disabled;
    };
    disable("btn-deploy-local-ocr", deploying || this.busy);
    disable("btn-cancel-local-ocr", !deploying);
    disable("btn-stop-local-ocr", !status.running || deploying);
    disable("btn-test-local-ocr", !status.installed || !status.enabled || deploying || this.busy || getFileManager()?.getCurrentFile()?.file_type !== "pdf");
    const toggle = document.getElementById("toggle-local-ocr");
    if (toggle) {
      toggle.checked = status.enabled;
      toggle.disabled = !status.installed || deploying || this.busy;
    }
    const progress = document.getElementById("local-ocr-progress");
    if (progress) {
      progress.hidden = !deploying;
      if (status.progress.total && status.progress.completed !== null) {
        progress.max = status.progress.total;
        progress.value = status.progress.completed;
      } else progress.removeAttribute("value");
    }
    this.setText("local-ocr-logs", status.progress.logs.join("\n"));
    const logs = document.getElementById("local-ocr-log-details");
    if (logs && deploying) logs.open = true;
  }
}
const PROVIDER_CONFIG = {
  openai: {
    name: "OpenAI",
    defaultUrl: "https://api.openai.com/v1/chat/completions",
    icon: "https://registry.npmmirror.com/@lobehub/icons-static-png/latest/files/light/openai.png"
  },
  anthropic: {
    name: "Anthropic",
    defaultUrl: "https://api.anthropic.com/v1/messages",
    icon: "https://registry.npmmirror.com/@lobehub/icons-static-png/latest/files/light/anthropic.png"
  },
  gemini: {
    name: "Google Gemini",
    defaultUrl: "https://generativelanguage.googleapis.com/v1beta/models",
    icon: "https://registry.npmmirror.com/@lobehub/icons-static-png/latest/files/light/gemini.png"
  },
  deepseek: {
    name: "DeepSeek",
    defaultUrl: "https://api.deepseek.com/v1/chat/completions",
    icon: "https://registry.npmmirror.com/@lobehub/icons-static-png/latest/files/light/deepseek.png"
  },
  zhipu: {
    name: "智谱AI",
    defaultUrl: "https://open.bigmodel.cn/api/paas/v4/chat/completions",
    icon: "https://registry.npmmirror.com/@lobehub/icons-static-png/latest/files/light/zhipu.png"
  },
  qwen: {
    name: "通义千问",
    defaultUrl: "https://dashscope.aliyuncs.com/api/v1/services/aigc/text-generation/generation",
    icon: "https://registry.npmmirror.com/@lobehub/icons-static-png/latest/files/light/qwen.png"
  },
  moonshot: {
    name: "Moonshot",
    defaultUrl: "https://api.moonshot.cn/v1/chat/completions",
    icon: "https://registry.npmmirror.com/@lobehub/icons-static-png/latest/files/light/moonshot.png"
  },
  ollama: {
    name: "Ollama",
    defaultUrl: "http://localhost:11434/api/chat",
    icon: "https://registry.npmmirror.com/@lobehub/icons-static-png/latest/files/light/ollama.png"
  },
  siliconcloud: {
    name: "硅基流动",
    defaultUrl: "https://api.siliconflow.cn/v1/chat/completions",
    icon: "https://registry.npmmirror.com/@lobehub/icons-static-png/latest/files/light/siliconcloud.png"
  },
  doubao: {
    name: "豆包",
    defaultUrl: "https://ark.cn-beijing.volces.com/api/v3/chat/completions",
    icon: "https://registry.npmmirror.com/@lobehub/icons-static-png/latest/files/light/doubao.png"
  },
  groq: {
    name: "Groq",
    defaultUrl: "https://api.groq.com/openai/v1/chat/completions",
    icon: "https://registry.npmmirror.com/@lobehub/icons-static-png/latest/files/light/groq.png"
  },
  azure: {
    name: "Azure OpenAI",
    defaultUrl: "https://YOUR_RESOURCE.openai.azure.com/openai/deployments/YOUR_DEPLOYMENT/chat/completions?api-version=2024-02-01",
    icon: "https://registry.npmmirror.com/@lobehub/icons-static-png/latest/files/light/azure.png"
  },
  custom: {
    name: "自定义",
    defaultUrl: "",
    icon: ""
  }
};
class SettingsManager {
  localOcr = new LocalOcrManager(() => this.loadConfig());
  config = null;
  selectedProvider = "";
  async init() {
    this.localOcr.init();
    await this.loadConfig();
    this.bindNavigationEvents();
    this.bindProviderCardEvents();
    this.bindLogEvents();
  }
  bindNavigationEvents() {
    const navItems = document.querySelectorAll(".settings-nav-item");
    navItems.forEach((item) => {
      item.addEventListener("click", () => {
        const section = item.getAttribute("data-section");
        if (section) {
          this.switchSection(section);
        }
      });
    });
  }
  switchSection(section) {
    this.localOcr.setVisible(section === "tools");
    document.querySelectorAll(".settings-nav-item").forEach((item) => {
      item.classList.toggle("active", item.getAttribute("data-section") === section);
    });
    document.querySelectorAll(".settings-section-panel").forEach((panel) => {
      panel.classList.toggle("active", panel.id === `section-${section}`);
    });
    if (section === "logs") {
      this.loadLogs();
    }
    if (section === "tools") {
      this.checkMinerU();
    }
  }
  bindProviderCardEvents() {
    const providerGrid = document.getElementById("provider-grid");
    if (providerGrid) {
      providerGrid.addEventListener("click", (e) => {
        const card = e.target.closest(".provider-card");
        if (card) {
          const provider = card.getAttribute("data-provider");
          if (provider) {
            this.showAddModelDialogForProvider(provider);
          }
        }
      });
    }
  }
  async loadConfig() {
    try {
      this.config = await invoke("get_config");
      this.updateUI();
    } catch (error) {
      console.error("加载配置失败:", error);
      this.config = {
        storage_path: "",
        theme: "system",
        models: [],
        reading_model: "",
        analysis_model: "",
        solving_model: "",
        use_paddle_ocr: false,
        mineru_installed: false,
        paddle_ocr_url: "",
        paddle_ocr_token: ""
      };
    }
  }
  updateUI() {
    if (!this.config) return;
    const shortcut = document.getElementById("chat-send-key");
    const identity = document.getElementById("chat-assistant-identity");
    if (shortcut) shortcut.value = this.config.chat_modifier_enter ? "modifier-enter" : "enter";
    if (identity) identity.value = this.config.chat_assistant_identity ?? "";
    configureChatShortcut(this.config.chat_modifier_enter === true);
    const pathInput = document.getElementById("input-storage-path");
    if (pathInput && this.config.storage_path) {
      pathInput.value = this.config.storage_path;
    }
    const themeRadios = document.querySelectorAll('input[name="theme"]');
    themeRadios.forEach((radio) => {
      const input = radio;
      if (input.value === this.config?.theme) {
        input.checked = true;
      }
    });
    this.renderModelList();
    this.updateModelSelects();
    this.updateProviderCards();
    this.updateToolsSettings();
  }
  async updateToolsSettings() {
    if (!this.config) return;
    const mineruBadge = document.getElementById("mineru-status-badge");
    const installBtn = document.getElementById("btn-install-mineru");
    try {
      const isInstalled = await invoke("check_mineru_installed");
      this.config.mineru_installed = isInstalled;
      if (mineruBadge) {
        if (isInstalled) {
          mineruBadge.textContent = "已安装";
          mineruBadge.classList.add("installed");
          mineruBadge.classList.remove("installing");
        } else {
          mineruBadge.textContent = "未安装";
          mineruBadge.classList.remove("installed", "installing");
        }
      }
      if (installBtn) {
        installBtn.disabled = isInstalled;
        if (isInstalled) {
          installBtn.innerHTML = '<i class="bi bi-check-circle"></i> 已安装';
        }
      }
    } catch (error) {
      console.error("检测 MinerU 状态失败:", error);
    }
    const paddleToggle = document.getElementById("toggle-paddle-ocr");
    const paddleConfig = document.getElementById("paddle-ocr-config");
    const paddleUrlInput = document.getElementById("input-paddle-url");
    const paddleTokenInput = document.getElementById("input-paddle-token");
    if (paddleToggle) {
      paddleToggle.checked = this.config.use_paddle_ocr;
    }
    if (paddleConfig) {
      paddleConfig.classList.toggle("visible", this.config.use_paddle_ocr);
    }
    if (paddleUrlInput && this.config.paddle_ocr_url) {
      paddleUrlInput.value = this.config.paddle_ocr_url;
    }
    if (paddleTokenInput && this.config.paddle_ocr_token) {
      paddleTokenInput.value = this.config.paddle_ocr_token;
    }
  }
  renderModelList() {
    const container = document.getElementById("model-list");
    if (!container || !this.config) return;
    if (this.config.models.length === 0) {
      container.innerHTML = "";
      return;
    }
    container.innerHTML = this.config.models.map((model) => {
      const providerConfig = PROVIDER_CONFIG[model.provider] || PROVIDER_CONFIG.custom;
      return `
                <div class="model-item" data-model-id="${model.id}">
                    ${providerConfig.icon ? `<img src="${providerConfig.icon}" alt="${providerConfig.name}" class="model-item-icon">` : '<i class="bi bi-cpu model-item-icon" style="font-size: 24px;"></i>'}
                    <div class="model-item-info">
                        <div class="model-item-name">${model.name}</div>
                        <div class="model-item-provider">${providerConfig.name} - ${model.model_name}</div>
                    </div>
                    <div class="model-item-actions">
                        <button class="btn btn-sm btn-outline-danger btn-delete-model" data-model-id="${model.id}">
                            <i class="bi bi-trash"></i>
                        </button>
                    </div>
                </div>
            `;
    }).join("");
    container.querySelectorAll(".btn-delete-model").forEach((btn) => {
      btn.addEventListener("click", async (e) => {
        const modelId = e.currentTarget.dataset.modelId;
        if (modelId) {
          await this.removeModel(modelId);
        }
      });
    });
  }
  updateProviderCards() {
    if (!this.config) return;
    const configuredProviders = new Set(this.config.models.map((m) => m.provider));
    document.querySelectorAll(".provider-card").forEach((card) => {
      const provider = card.getAttribute("data-provider");
      if (provider && configuredProviders.has(provider)) {
        card.classList.add("configured");
      } else {
        card.classList.remove("configured");
      }
    });
  }
  updateModelSelects() {
    if (!this.config) return;
    const readingSelect = document.getElementById("select-reading-model");
    const analysisSelect = document.getElementById("select-analysis-model");
    const solvingSelect = document.getElementById("select-solving-model");
    const selects = [readingSelect, analysisSelect, solvingSelect];
    const selectedValues = [
      this.config.reading_model,
      this.config.analysis_model,
      this.config.solving_model
    ];
    selects.forEach((select, index) => {
      if (!select) return;
      select.innerHTML = `<option value="">请选择模型</option>` + this.config.models.map(
        (model) => `<option value="${model.id}" ${selectedValues[index] === model.id ? "selected" : ""}>
                        ${model.name}
                    </option>`
      ).join("");
    });
  }
  showSettings() {
    const modal = document.getElementById("settings-modal");
    if (modal) {
      modal.style.display = "flex";
      this.loadConfig();
      this.switchSection("general");
    }
  }
  hideSettings() {
    this.localOcr.setVisible(false);
    const modal = document.getElementById("settings-modal");
    if (modal) {
      modal.style.display = "none";
    }
  }
  async saveSettings() {
    if (!this.config) return;
    const readingSelect = document.getElementById("select-reading-model");
    const analysisSelect = document.getElementById("select-analysis-model");
    const solvingSelect = document.getElementById("select-solving-model");
    this.config.reading_model = readingSelect?.value || "";
    this.config.analysis_model = analysisSelect?.value || "";
    this.config.solving_model = solvingSelect?.value || "";
    this.config.chat_modifier_enter = document.getElementById("chat-send-key")?.value === "modifier-enter";
    this.config.chat_assistant_identity = document.getElementById("chat-assistant-identity")?.value.trim() ?? "";
    const themeRadio = document.querySelector('input[name="theme"]:checked');
    if (themeRadio) {
      this.config.theme = themeRadio.value;
    }
    const paddleToggle = document.getElementById("toggle-paddle-ocr");
    const paddleUrlInput = document.getElementById("input-paddle-url");
    const paddleTokenInput = document.getElementById("input-paddle-token");
    this.config.use_paddle_ocr = paddleToggle?.checked || false;
    this.config.paddle_ocr_url = paddleUrlInput?.value?.trim() || "";
    this.config.paddle_ocr_token = paddleTokenInput?.value?.trim() || "";
    try {
      await invoke("save_config", { configData: this.config });
      configureChatShortcut(this.config.chat_modifier_enter === true);
      const themeManager2 = getThemeManager();
      if (themeManager2) {
        themeManager2.setTheme(this.config.theme);
      }
      this.hideSettings();
    } catch (error) {
      console.error("保存配置失败:", error);
    }
  }
  async browseStoragePath() {
    const selected = await open({
      directory: true,
      multiple: false,
      title: "选择存储路径"
    });
    if (selected && typeof selected === "string") {
      const pathInput = document.getElementById("input-storage-path");
      if (pathInput) {
        pathInput.value = selected;
      }
      if (this.config) {
        this.config.storage_path = selected;
      }
      try {
        await invoke("set_storage_path", { path: selected });
      } catch (error) {
        console.error("设置存储路径失败:", error);
      }
    }
  }
  showAddModelDialogForProvider(provider) {
    this.selectedProvider = provider;
    const providerConfig = PROVIDER_CONFIG[provider] || PROVIDER_CONFIG.custom;
    const modal = document.getElementById("add-model-modal");
    const titleEl = document.getElementById("add-model-title");
    const iconEl = document.getElementById("modal-provider-icon");
    const providerSelectGroup = document.getElementById("provider-select-group");
    const providerSelect = document.getElementById("select-model-provider");
    const urlInput = document.getElementById("input-model-url");
    const apiKeyGroup = document.getElementById("api-key-group");
    if (modal) {
      modal.style.display = "flex";
      if (titleEl) {
        titleEl.textContent = provider === "custom" ? "添加自定义模型" : `添加 ${providerConfig.name} 模型`;
      }
      if (iconEl) {
        if (providerConfig.icon) {
          iconEl.src = providerConfig.icon;
          iconEl.style.display = "block";
        } else {
          iconEl.style.display = "none";
        }
      }
      if (providerSelectGroup) {
        providerSelectGroup.style.display = provider === "custom" ? "block" : "none";
      }
      if (providerSelect) {
        providerSelect.value = provider;
      }
      if (urlInput) {
        urlInput.value = providerConfig.defaultUrl;
        urlInput.placeholder = providerConfig.defaultUrl || "请输入 API URL";
      }
      if (apiKeyGroup) {
        apiKeyGroup.style.display = provider === "ollama" ? "none" : "block";
      }
      const nameInput = document.getElementById("input-model-name");
      const keyInput = document.getElementById("input-model-key");
      const modelIdInput = document.getElementById("input-model-id");
      if (nameInput) nameInput.value = "";
      if (keyInput) keyInput.value = "";
      if (modelIdInput) modelIdInput.value = "";
    }
  }
  showAddModelDialog() {
    this.showAddModelDialogForProvider("custom");
  }
  hideAddModelDialog() {
    const modal = document.getElementById("add-model-modal");
    if (modal) {
      modal.style.display = "none";
    }
    this.selectedProvider = "";
  }
  async addModel() {
    const nameInput = document.getElementById("input-model-name");
    const providerSelect = document.getElementById("select-model-provider");
    const urlInput = document.getElementById("input-model-url");
    const keyInput = document.getElementById("input-model-key");
    const modelIdInput = document.getElementById("input-model-id");
    const name = nameInput?.value?.trim();
    const provider = this.selectedProvider || providerSelect?.value || "custom";
    const apiUrl = urlInput?.value?.trim();
    const apiKey = keyInput?.value?.trim() || "";
    const modelName = modelIdInput?.value?.trim();
    const needsApiKey = provider !== "ollama";
    if (!name || !apiUrl || !modelName) {
      alert("请填写所有必填字段");
      return;
    }
    if (needsApiKey && !apiKey) {
      alert("请填写 API Key");
      return;
    }
    const model = {
      id: `model_${Date.now()}`,
      name,
      provider,
      api_url: apiUrl,
      api_key: apiKey,
      model_name: modelName
    };
    try {
      await invoke("add_model", { model });
      if (this.config) {
        this.config.models.push(model);
        this.renderModelList();
        this.updateModelSelects();
        this.updateProviderCards();
      }
      this.hideAddModelDialog();
    } catch (error) {
      console.error("添加模型失败:", error);
    }
  }
  async removeModel(modelId) {
    try {
      await invoke("remove_model", { modelId });
      if (this.config) {
        this.config.models = this.config.models.filter((m) => m.id !== modelId);
        if (this.config.reading_model === modelId) {
          this.config.reading_model = "";
        }
        if (this.config.analysis_model === modelId) {
          this.config.analysis_model = "";
        }
        if (this.config.solving_model === modelId) {
          this.config.solving_model = "";
        }
        this.renderModelList();
        this.updateModelSelects();
        this.updateProviderCards();
      }
    } catch (error) {
      console.error("删除模型失败:", error);
    }
  }
  async testModel() {
    const urlInput = document.getElementById("input-model-url");
    const keyInput = document.getElementById("input-model-key");
    const modelIdInput = document.getElementById("input-model-id");
    const testButton = document.getElementById("btn-test-model");
    const apiUrl = urlInput?.value?.trim();
    const apiKey = keyInput?.value?.trim() || "";
    const modelName = modelIdInput?.value?.trim();
    const provider = this.selectedProvider;
    const needsApiKey = provider !== "ollama";
    if (!apiUrl || !modelName) {
      alert("请先填写 API URL 和模型标识");
      return;
    }
    if (needsApiKey && !apiKey) {
      alert("请先填写 API Key");
      return;
    }
    const originalContent = testButton.innerHTML;
    testButton.innerHTML = '<i class="bi bi-arrow-repeat spin"></i> 测试中...';
    testButton.disabled = true;
    try {
      const response = await invoke("test_model", {
        apiUrl,
        apiKey,
        modelName
      });
      testButton.innerHTML = '<i class="bi bi-check-circle"></i> 连接成功';
      testButton.classList.remove("btn-outline-primary", "btn-outline-danger");
      testButton.classList.add("btn-outline-success");
      console.log("模型响应:", response);
      setTimeout(() => {
        testButton.innerHTML = originalContent;
        testButton.classList.remove("btn-outline-success");
        testButton.classList.add("btn-outline-primary");
        testButton.disabled = false;
      }, 3e3);
    } catch (error) {
      testButton.innerHTML = '<i class="bi bi-x-circle"></i> 连接失败';
      testButton.classList.remove("btn-outline-primary", "btn-outline-success");
      testButton.classList.add("btn-outline-danger");
      console.error("测试模型失败:", error);
      alert(`测试失败: ${error}`);
      setTimeout(() => {
        testButton.innerHTML = originalContent;
        testButton.classList.remove("btn-outline-danger");
        testButton.classList.add("btn-outline-primary");
        testButton.disabled = false;
      }, 3e3);
    }
  }
  mineruInstallUnlisten = null;
  async installMinerU() {
    const installBtn = document.getElementById("btn-install-mineru");
    const badge = document.getElementById("mineru-status-badge");
    const terminalContainer = document.getElementById("terminal-container");
    const terminalOutput = document.getElementById("terminal-output");
    if (!installBtn) return;
    const originalContent = installBtn.innerHTML;
    installBtn.innerHTML = '<i class="bi bi-arrow-repeat spin"></i> 安装中...';
    installBtn.disabled = true;
    if (badge) {
      badge.removeAttribute("data-tone");
      badge.textContent = "安装中";
      badge.classList.add("installing");
      badge.classList.remove("installed");
    }
    if (terminalContainer) {
      terminalContainer.style.display = "block";
    }
    if (terminalOutput) {
      terminalOutput.innerHTML = "";
    }
    this.mineruInstallUnlisten = await listen("mineru-install-output", (event) => {
      if (terminalOutput) {
        this.appendTerminalOutput(terminalOutput, event.payload.type, event.payload.message);
      }
    });
    try {
      await invoke("install_mineru");
      installBtn.innerHTML = '<i class="bi bi-check-circle"></i> 已安装';
      if (badge) {
        badge.textContent = "已安装";
        badge.classList.remove("installing");
        badge.classList.add("installed");
      }
      if (this.config) {
        this.config.mineru_installed = true;
      }
    } catch (error) {
      installBtn.innerHTML = originalContent;
      installBtn.disabled = false;
      if (badge) {
        badge.textContent = "安装失败";
        badge.classList.remove("installing", "installed");
        badge.setAttribute("data-tone", "error");
      }
      console.error("安装 MinerU 失败:", error);
    } finally {
      if (this.mineruInstallUnlisten) {
        this.mineruInstallUnlisten();
        this.mineruInstallUnlisten = null;
      }
    }
  }
  closeTerminal() {
    const terminalContainer = document.getElementById("terminal-container");
    if (terminalContainer) {
      terminalContainer.style.display = "none";
    }
  }
  async checkMinerU() {
    const badge = document.getElementById("mineru-status-badge");
    const installBtn = document.getElementById("btn-install-mineru");
    const checkBtn = document.getElementById("btn-check-mineru");
    const pathInfo = document.getElementById("mineru-path-info");
    const exePath = document.getElementById("mineru-exe-path");
    const pathStatus = document.getElementById("mineru-path-status");
    if (checkBtn) {
      checkBtn.innerHTML = '<i class="bi bi-arrow-repeat spin"></i>';
      checkBtn.disabled = true;
    }
    try {
      const info = await invoke("get_mineru_full_info");
      if (this.config) {
        this.config.mineru_installed = info.is_installed;
      }
      if (badge) {
        badge.removeAttribute("data-tone");
        if (info.command_available && info.models_downloaded) {
          badge.textContent = "已就绪";
          badge.classList.add("installed");
          badge.classList.remove("installing");
        } else if (info.is_installed) {
          badge.textContent = info.models_downloaded ? "已就绪" : "需下载模型";
          badge.classList.remove("installed");
          badge.setAttribute("data-tone", "warning");
        } else {
          badge.textContent = "未安装";
          badge.classList.remove("installed", "installing");
        }
      }
      if (pathInfo) {
        if (info.is_installed) {
          pathInfo.style.display = "block";
          if (exePath) {
            exePath.textContent = info.executable_path || "未找到可执行文件";
          }
          if (pathStatus) {
            if (info.command_available) {
              pathStatus.innerHTML = '<i class="bi bi-check-circle-fill text-success"></i><span>命令可用</span>';
            } else {
              pathStatus.innerHTML = '<i class="bi bi-exclamation-triangle-fill text-warning"></i><span>命令不可用，请检查 Python Scripts 目录是否在 PATH 中</span>';
            }
          }
        } else {
          pathInfo.style.display = "none";
        }
      }
      if (installBtn) {
        installBtn.disabled = info.command_available;
        if (info.command_available) {
          installBtn.innerHTML = '<i class="bi bi-check-circle"></i> 已安装';
        } else if (info.is_installed) {
          installBtn.innerHTML = '<i class="bi bi-arrow-repeat"></i> 重新检测路径';
        } else {
          installBtn.innerHTML = '<i class="bi bi-download"></i> 安装 MinerU';
        }
      }
      this.updateModelStatus(info);
    } catch (error) {
      console.error("检测 MinerU 失败:", error);
    } finally {
      if (checkBtn) {
        checkBtn.innerHTML = '<i class="bi bi-arrow-repeat"></i> 检测';
        checkBtn.disabled = false;
      }
    }
  }
  updateModelStatus(info) {
    const modelsDir = document.getElementById("mineru-models-dir");
    if (modelsDir) {
      if (info.models_dir) {
        modelsDir.textContent = info.models_dir;
      } else {
        modelsDir.textContent = "请先配置 BooQ 存储路径";
      }
    }
    const modelscopeBadge = document.getElementById("modelscope-badge");
    const btnInstallModelscope = document.getElementById("btn-install-modelscope");
    if (modelscopeBadge) {
      if (info.modelscope_installed) {
        modelscopeBadge.textContent = "已安装";
        modelscopeBadge.classList.add("installed");
        modelscopeBadge.classList.remove("installing");
      } else {
        modelscopeBadge.textContent = "未安装";
        modelscopeBadge.classList.remove("installed", "installing");
      }
    }
    if (btnInstallModelscope) {
      btnInstallModelscope.disabled = info.modelscope_installed;
      if (info.modelscope_installed) {
        btnInstallModelscope.innerHTML = '<i class="bi bi-check-circle"></i> 已安装';
      } else {
        btnInstallModelscope.innerHTML = '<i class="bi bi-download"></i> 安装 ModelScope';
      }
    }
    const mainModelBadge = document.getElementById("main-model-badge");
    const btnDownloadMainModel = document.getElementById("btn-download-main-model");
    if (mainModelBadge) {
      if (info.models_downloaded) {
        mainModelBadge.textContent = "已下载";
        mainModelBadge.classList.add("installed");
        mainModelBadge.classList.remove("installing");
      } else {
        mainModelBadge.textContent = "未下载";
        mainModelBadge.classList.remove("installed", "installing");
      }
    }
    if (btnDownloadMainModel) {
      btnDownloadMainModel.disabled = info.models_downloaded;
      if (info.models_downloaded) {
        btnDownloadMainModel.innerHTML = '<i class="bi bi-check-circle"></i> 已下载';
      } else {
        btnDownloadMainModel.innerHTML = '<i class="bi bi-download"></i> 下载主模型';
      }
    }
    const ocrModelBadge = document.getElementById("ocr-model-badge");
    const btnDownloadOcrModel = document.getElementById("btn-download-ocr-model");
    if (ocrModelBadge) {
      if (info.ocr_models_downloaded) {
        ocrModelBadge.textContent = "已下载";
        ocrModelBadge.classList.add("installed");
        ocrModelBadge.classList.remove("installing");
      } else {
        ocrModelBadge.textContent = "未下载";
        ocrModelBadge.classList.remove("installed", "installing");
      }
    }
    if (btnDownloadOcrModel) {
      btnDownloadOcrModel.disabled = info.ocr_models_downloaded;
      if (info.ocr_models_downloaded) {
        btnDownloadOcrModel.innerHTML = '<i class="bi bi-check-circle"></i> 已下载';
      } else {
        btnDownloadOcrModel.innerHTML = '<i class="bi bi-download"></i> 下载 OCR 模型';
      }
    }
    const btnUpdateConfig = document.getElementById("btn-update-mineru-config");
    if (btnUpdateConfig) {
      btnUpdateConfig.disabled = !info.models_downloaded;
    }
  }
  // 终端输出缓冲区（用于批量处理输出）
  terminalBuffers = /* @__PURE__ */ new Map();
  // 批量追加终端输出（解决输出刷新太快的问题）
  appendTerminalOutput(terminalOutput, type, message) {
    const terminalId = terminalOutput.id;
    if (!this.terminalBuffers.has(terminalId)) {
      this.terminalBuffers.set(terminalId, { messages: [], pending: false });
    }
    const buffer = this.terminalBuffers.get(terminalId);
    buffer.messages.push({ type, message });
    if (!buffer.pending) {
      buffer.pending = true;
      requestAnimationFrame(() => {
        this.flushTerminalBuffer(terminalOutput, terminalId);
      });
    }
  }
  flushTerminalBuffer(terminalOutput, terminalId) {
    const buffer = this.terminalBuffers.get(terminalId);
    if (!buffer || buffer.messages.length === 0) return;
    const fragment = document.createDocumentFragment();
    for (const { type, message } of buffer.messages) {
      const span = document.createElement("span");
      span.className = `${type}-line`;
      span.textContent = message;
      fragment.appendChild(span);
    }
    terminalOutput.appendChild(fragment);
    terminalOutput.scrollTop = terminalOutput.scrollHeight;
    buffer.messages = [];
    buffer.pending = false;
  }
  modelscopeUnlisten = null;
  mainModelUnlisten = null;
  ocrModelUnlisten = null;
  async installModelScope() {
    const btn = document.getElementById("btn-install-modelscope");
    const badge = document.getElementById("modelscope-badge");
    const terminalContainer = document.getElementById("modelscope-terminal-container");
    const terminalOutput = document.getElementById("modelscope-terminal-output");
    if (!btn) return;
    const originalContent = btn.innerHTML;
    btn.innerHTML = '<i class="bi bi-arrow-repeat spin"></i> 安装中...';
    btn.disabled = true;
    if (badge) {
      badge.removeAttribute("data-tone");
      badge.textContent = "安装中";
      badge.classList.add("installing");
      badge.classList.remove("installed");
    }
    if (terminalContainer) {
      terminalContainer.style.display = "block";
    }
    if (terminalOutput) {
      terminalOutput.innerHTML = "";
    }
    this.modelscopeUnlisten = await listen("mineru-model-output", (event) => {
      if (terminalOutput && event.payload.model_type === "deps") {
        this.appendTerminalOutput(terminalOutput, event.payload.type, event.payload.message);
      }
    });
    try {
      await invoke("install_modelscope");
      btn.innerHTML = '<i class="bi bi-check-circle"></i> 已安装';
      if (badge) {
        badge.textContent = "已安装";
        badge.classList.remove("installing");
        badge.classList.add("installed");
      }
      await this.checkMinerU();
    } catch (error) {
      btn.innerHTML = originalContent;
      btn.disabled = false;
      if (badge) {
        badge.textContent = "安装失败";
        badge.classList.remove("installing", "installed");
        badge.setAttribute("data-tone", "error");
      }
      console.error("安装 modelscope 失败:", error);
    } finally {
      if (this.modelscopeUnlisten) {
        this.modelscopeUnlisten();
        this.modelscopeUnlisten = null;
      }
    }
  }
  async downloadMainModel() {
    const btn = document.getElementById("btn-download-main-model");
    const badge = document.getElementById("main-model-badge");
    const terminalContainer = document.getElementById("main-model-terminal-container");
    const terminalOutput = document.getElementById("main-model-terminal-output");
    if (!btn) return;
    const originalContent = btn.innerHTML;
    btn.innerHTML = '<i class="bi bi-arrow-repeat spin"></i> 下载中...';
    btn.disabled = true;
    if (badge) {
      badge.removeAttribute("data-tone");
      badge.textContent = "下载中";
      badge.classList.add("installing");
      badge.classList.remove("installed");
    }
    if (terminalContainer) {
      terminalContainer.style.display = "block";
    }
    if (terminalOutput) {
      terminalOutput.innerHTML = "";
    }
    this.mainModelUnlisten = await listen("mineru-model-output", (event) => {
      if (terminalOutput && event.payload.model_type === "main") {
        this.appendTerminalOutput(terminalOutput, event.payload.type, event.payload.message);
      }
    });
    try {
      await invoke("download_mineru_models");
      btn.innerHTML = '<i class="bi bi-check-circle"></i> 已下载';
      if (badge) {
        badge.textContent = "已下载";
        badge.classList.remove("installing");
        badge.classList.add("installed");
      }
      await this.checkMinerU();
    } catch (error) {
      btn.innerHTML = originalContent;
      btn.disabled = false;
      if (badge) {
        badge.textContent = "下载失败";
        badge.classList.remove("installing", "installed");
        badge.setAttribute("data-tone", "error");
      }
      console.error("下载主模型失败:", error);
    } finally {
      if (this.mainModelUnlisten) {
        this.mainModelUnlisten();
        this.mainModelUnlisten = null;
      }
    }
  }
  async downloadOcrModel() {
    const btn = document.getElementById("btn-download-ocr-model");
    const badge = document.getElementById("ocr-model-badge");
    const terminalContainer = document.getElementById("ocr-model-terminal-container");
    const terminalOutput = document.getElementById("ocr-model-terminal-output");
    if (!btn) return;
    const originalContent = btn.innerHTML;
    btn.innerHTML = '<i class="bi bi-arrow-repeat spin"></i> 下载中...';
    btn.disabled = true;
    if (badge) {
      badge.removeAttribute("data-tone");
      badge.textContent = "下载中";
      badge.classList.add("installing");
      badge.classList.remove("installed");
    }
    if (terminalContainer) {
      terminalContainer.style.display = "block";
    }
    if (terminalOutput) {
      terminalOutput.innerHTML = "";
    }
    this.ocrModelUnlisten = await listen("mineru-model-output", (event) => {
      if (terminalOutput && event.payload.model_type === "ocr") {
        this.appendTerminalOutput(terminalOutput, event.payload.type, event.payload.message);
      }
    });
    try {
      await invoke("download_ocr_models");
      btn.innerHTML = '<i class="bi bi-check-circle"></i> 已下载';
      if (badge) {
        badge.textContent = "已下载";
        badge.classList.remove("installing");
        badge.classList.add("installed");
      }
      await this.checkMinerU();
    } catch (error) {
      btn.innerHTML = originalContent;
      btn.disabled = false;
      if (badge) {
        badge.textContent = "下载失败";
        badge.classList.remove("installing", "installed");
        badge.setAttribute("data-tone", "error");
      }
      console.error("下载 OCR 模型失败:", error);
    } finally {
      if (this.ocrModelUnlisten) {
        this.ocrModelUnlisten();
        this.ocrModelUnlisten = null;
      }
    }
  }
  closeModelscopeTerminal() {
    const terminalContainer = document.getElementById("modelscope-terminal-container");
    if (terminalContainer) {
      terminalContainer.style.display = "none";
    }
  }
  closeMainModelTerminal() {
    const terminalContainer = document.getElementById("main-model-terminal-container");
    if (terminalContainer) {
      terminalContainer.style.display = "none";
    }
  }
  closeOcrModelTerminal() {
    const terminalContainer = document.getElementById("ocr-model-terminal-container");
    if (terminalContainer) {
      terminalContainer.style.display = "none";
    }
  }
  async updateMineruConfig() {
    const btn = document.getElementById("btn-update-mineru-config");
    if (!btn) return;
    const originalContent = btn.innerHTML;
    btn.innerHTML = '<i class="bi bi-arrow-repeat spin"></i> 更新中...';
    btn.disabled = true;
    try {
      await invoke("update_mineru_config");
      btn.innerHTML = '<i class="bi bi-check-circle"></i> 配置成功';
      setTimeout(() => {
        btn.innerHTML = originalContent;
        btn.disabled = false;
      }, 3e3);
      await this.checkMinerU();
    } catch (error) {
      btn.innerHTML = originalContent;
      btn.disabled = false;
      console.error("更新配置失败:", error);
      alert("更新配置失败: " + error);
    }
  }
  togglePaddleOcrConfig() {
    const paddleToggle = document.getElementById("toggle-paddle-ocr");
    const paddleConfig = document.getElementById("paddle-ocr-config");
    if (paddleConfig && paddleToggle) {
      paddleConfig.classList.toggle("visible", paddleToggle.checked);
    }
  }
  // ==================== 日志管理 ====================
  async loadLogs() {
    try {
      const logs = await invoke("get_logs");
      this.displayLogs(logs);
    } catch (error) {
      console.error("加载日志失败:", error);
    }
  }
  displayLogs(logs) {
    const container = document.getElementById("log-container");
    if (!container) return;
    const filters = this.getLogFilters();
    const filteredLogs = logs.filter((log) => filters.includes(log.level.toLowerCase()));
    if (filteredLogs.length === 0) {
      container.innerHTML = '<div class="log-empty">暂无日志记录</div>';
      return;
    }
    const html2 = filteredLogs.reverse().map((log) => `
            <div class="log-entry">
                <span class="log-time">${log.timestamp}</span>
                <span class="log-level level-${log.level.toLowerCase()}">${log.level}</span>
                <span class="log-source">${log.source}</span>
                <span class="log-message">${this.escapeHtml(log.message)}</span>
            </div>
        `).join("");
    container.innerHTML = html2;
  }
  getLogFilters() {
    const filters = [];
    document.querySelectorAll(".log-filter-check").forEach((checkbox) => {
      const input = checkbox;
      if (input.checked) {
        const level = input.getAttribute("data-level");
        if (level) filters.push(level);
      }
    });
    return filters;
  }
  escapeHtml(text2) {
    const div = document.createElement("div");
    div.textContent = text2;
    return div.innerHTML;
  }
  async clearLogs() {
    try {
      await invoke("clear_logs");
      const container = document.getElementById("log-container");
      if (container) {
        container.innerHTML = '<div class="log-empty">暂无日志记录</div>';
      }
    } catch (error) {
      console.error("清空日志失败:", error);
    }
  }
  bindLogEvents() {
    const refreshBtn = document.getElementById("btn-refresh-logs");
    if (refreshBtn) {
      refreshBtn.addEventListener("click", () => this.loadLogs());
    }
    const clearBtn = document.getElementById("btn-clear-logs");
    if (clearBtn) {
      clearBtn.addEventListener("click", () => this.clearLogs());
    }
    document.querySelectorAll(".log-filter-check").forEach((checkbox) => {
      checkbox.addEventListener("change", () => this.loadLogs());
    });
  }
  getConfig() {
    return this.config;
  }
}
class ThemeManager {
  currentTheme = "system";
  actualTheme = "light";
  mediaQuery;
  constructor() {
    this.mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
  }
  async init() {
    this.mediaQuery.addEventListener("change", (e) => {
      if (this.currentTheme === "system") {
        this.applyTheme(e.matches ? "dark" : "light");
      }
    });
    await this.loadSavedTheme();
  }
  async loadSavedTheme() {
    try {
      const config = await invoke("get_config");
      if (config && config.theme) {
        this.setTheme(config.theme);
      } else {
        this.setTheme("system");
      }
    } catch (error) {
      console.error("加载主题设置失败:", error);
      this.setTheme("system");
    }
  }
  setTheme(mode) {
    this.currentTheme = mode;
    if (mode === "system") {
      const systemDark = this.mediaQuery.matches;
      this.applyTheme(systemDark ? "dark" : "light");
    } else {
      this.applyTheme(mode);
    }
    this.updateThemeButton();
  }
  applyTheme(theme) {
    this.actualTheme = theme;
    document.documentElement.setAttribute("data-theme", theme);
  }
  cycleTheme() {
    const themes = ["light", "dark", "system"];
    const currentIndex = themes.indexOf(this.currentTheme);
    const nextIndex = (currentIndex + 1) % themes.length;
    this.setTheme(themes[nextIndex]);
    const themeRadios = document.querySelectorAll('input[name="theme"]');
    themeRadios.forEach((radio) => {
      const input = radio;
      input.checked = input.value === this.currentTheme;
    });
  }
  updateThemeButton() {
    const btn = document.getElementById("btn-theme");
    if (!btn) return;
    const icons = {
      "light": "bi-sun",
      "dark": "bi-moon",
      "system": "bi-circle-half"
    };
    const titles = {
      "light": "白天模式",
      "dark": "夜间模式",
      "system": "跟随系统"
    };
    const icon = btn.querySelector("i");
    if (icon) {
      icon.className = `bi ${icons[this.currentTheme]}`;
    }
    btn.title = titles[this.currentTheme];
  }
  getCurrentTheme() {
    return this.currentTheme;
  }
  getActualTheme() {
    return this.actualTheme;
  }
}
class ContextMenu {
  fileManager;
  menu = null;
  constructor(fileManager2) {
    this.fileManager = fileManager2;
  }
  init() {
    this.menu = document.getElementById("context-menu");
    document.addEventListener("click", (e) => {
      if (this.menu && !this.menu.contains(e.target)) {
        this.hide();
      }
    });
    this.bindMenuItems();
  }
  bindMenuItems() {
    if (!this.menu) return;
    this.menu.querySelectorAll(".context-menu-item").forEach((item) => {
      item.addEventListener("click", (e) => {
        const action = e.currentTarget.dataset.action;
        const fileId = this.menu?.dataset.fileId;
        if (action && fileId) {
          this.handleAction(action, fileId);
        }
        this.hide();
      });
    });
  }
  handleAction(action, fileId) {
    switch (action) {
      case "copy":
        this.fileManager.copyFile(fileId);
        break;
      case "paste":
        this.fileManager.pasteFile();
        break;
      case "rename":
        this.fileManager.showRenameDialog(fileId);
        break;
      case "delete":
        this.fileManager.showDeleteConfirm(fileId);
        break;
    }
  }
  show(x, y, fileId) {
    if (!this.menu) return;
    this.menu.style.display = "block";
    this.menu.style.left = `${x}px`;
    this.menu.style.top = `${y}px`;
    this.menu.dataset.fileId = fileId;
    const rect = this.menu.getBoundingClientRect();
    if (rect.right > window.innerWidth) {
      this.menu.style.left = `${x - rect.width}px`;
    }
    if (rect.bottom > window.innerHeight) {
      this.menu.style.top = `${y - rect.height}px`;
    }
  }
  hide() {
    if (this.menu) {
      this.menu.style.display = "none";
    }
  }
}
let fileManager;
let previewManager;
let questionManager;
let settingsManager;
let themeManager;
let contextMenu;
async function initApp() {
  console.log("BooQ 正在初始化...");
  themeManager = new ThemeManager();
  await themeManager.init();
  settingsManager = new SettingsManager();
  await settingsManager.init();
  fileManager = new FileManager();
  await fileManager.init();
  previewManager = new PreviewManager();
  await previewManager.init();
  questionManager = new QuestionManager((fileId, citation) => {
    if (fileManager.getCurrentFile()?.id !== fileId) return;
    showWorkspace("reader");
    document.getElementById("workspace-trigger")?.focus();
    void previewManager.openCitation(fileId, citation);
  });
  await questionManager.init();
  contextMenu = new ContextMenu(fileManager);
  contextMenu.init();
  bindTitlebarEvents();
  bindFileEvents();
  bindPreviewEvents();
  document.getElementById("show-reader")?.addEventListener("click", () => showWorkspace("reader"));
  document.getElementById("show-exercises")?.addEventListener("click", () => showWorkspace("exercises"));
  const picker = document.getElementById("workspace-switch");
  document.addEventListener("pointerdown", (event) => {
    if (picker?.open && event.target instanceof Node && !picker.contains(event.target)) picker.open = false;
  });
  picker?.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && picker.open) {
      picker.open = false;
      document.getElementById("workspace-trigger")?.focus();
    }
  });
  bindSettingsEvents();
  console.log("BooQ 初始化完成");
}
function showWorkspace(view) {
  const workspace = document.getElementById("workspace");
  if (!workspace) return;
  workspace.dataset.view = view;
  const label = document.getElementById("workspace-label");
  if (label) label.textContent = view === "reader" ? "教材" : "习题";
  document.getElementById("show-reader")?.setAttribute("aria-pressed", String(view === "reader"));
  document.getElementById("show-exercises")?.setAttribute("aria-pressed", String(view === "exercises"));
  const picker = document.getElementById("workspace-switch");
  if (picker?.open) {
    picker.open = false;
    document.getElementById("workspace-trigger")?.focus();
  }
}
function bindTitlebarEvents() {
  document.getElementById("btn-minimize")?.addEventListener("click", () => {
    appWindow.minimize();
  });
  document.getElementById("btn-maximize")?.addEventListener("click", async () => {
    const isMaximized = await appWindow.isMaximized();
    if (isMaximized) {
      appWindow.unmaximize();
    } else {
      appWindow.maximize();
    }
  });
  document.getElementById("btn-close")?.addEventListener("click", () => {
    appWindow.close();
  });
  document.getElementById("btn-theme")?.addEventListener("click", () => {
    themeManager.cycleTheme();
  });
  document.getElementById("btn-settings")?.addEventListener("click", () => {
    settingsManager.showSettings();
  });
}
function bindFileEvents() {
  document.getElementById("btn-upload")?.addEventListener("click", async () => {
    const selected = await open({
      multiple: true,
      filters: [{
        name: "文档文件",
        extensions: ["pdf", "doc", "docx", "ppt", "pptx", "txt"]
      }]
    });
    if (selected) {
      const files = Array.isArray(selected) ? selected : [selected];
      for (const filePath of files) {
        const fileName = filePath.split(/[/\\]/).pop() || "unknown";
        await fileManager.uploadFile(filePath, fileName);
      }
      await fileManager.refreshFileList();
    }
  });
}
function bindPreviewEvents() {
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      const target = e.currentTarget;
      const mode = target.dataset.mode;
      if (mode) {
        previewManager.setMode(mode);
      }
    });
  });
  document.getElementById("btn-toggle-markdown-mode")?.addEventListener("click", () => previewManager.toggleMarkdownMode());
  document.getElementById("btn-refresh-ocr")?.addEventListener("click", async () => {
    await previewManager.refreshCurrentPage();
  });
  document.getElementById("btn-prev-page")?.addEventListener("click", () => {
    previewManager.prevPage();
  });
  document.getElementById("btn-next-page")?.addEventListener("click", () => {
    previewManager.nextPage();
  });
  document.getElementById("input-page")?.addEventListener("change", (e) => {
    const target = e.target;
    const page = parseInt(target.value);
    if (!isNaN(page)) {
      previewManager.goToPage(page);
    }
  });
}
function bindSettingsEvents() {
  document.getElementById("btn-close-settings")?.addEventListener("click", () => {
    settingsManager.hideSettings();
  });
  document.getElementById("btn-cancel-settings")?.addEventListener("click", () => {
    settingsManager.hideSettings();
  });
  document.getElementById("btn-save-settings")?.addEventListener("click", async () => {
    await settingsManager.saveSettings();
  });
  document.getElementById("btn-browse-path")?.addEventListener("click", async () => {
    await settingsManager.browseStoragePath();
  });
  document.querySelectorAll('input[name="theme"]').forEach((input) => {
    input.addEventListener("change", (e) => {
      const target = e.target;
      themeManager.setTheme(target.value);
    });
  });
  document.getElementById("btn-add-model")?.addEventListener("click", () => {
    settingsManager.showAddModelDialog();
  });
  document.getElementById("btn-close-add-model")?.addEventListener("click", () => {
    settingsManager.hideAddModelDialog();
  });
  document.getElementById("btn-cancel-add-model")?.addEventListener("click", () => {
    settingsManager.hideAddModelDialog();
  });
  document.getElementById("btn-confirm-add-model")?.addEventListener("click", async () => {
    await settingsManager.addModel();
  });
  document.getElementById("btn-test-model")?.addEventListener("click", async () => {
    await settingsManager.testModel();
  });
  document.getElementById("btn-install-mineru")?.addEventListener("click", async () => {
    await settingsManager.installMinerU();
  });
  document.getElementById("btn-check-mineru")?.addEventListener("click", async () => {
    await settingsManager.checkMinerU();
  });
  document.getElementById("btn-close-terminal")?.addEventListener("click", () => {
    settingsManager.closeTerminal();
  });
  document.getElementById("btn-install-modelscope")?.addEventListener("click", async () => {
    await settingsManager.installModelScope();
  });
  document.getElementById("btn-close-modelscope-terminal")?.addEventListener("click", () => {
    settingsManager.closeModelscopeTerminal();
  });
  document.getElementById("btn-download-main-model")?.addEventListener("click", async () => {
    await settingsManager.downloadMainModel();
  });
  document.getElementById("btn-close-main-model-terminal")?.addEventListener("click", () => {
    settingsManager.closeMainModelTerminal();
  });
  document.getElementById("btn-download-ocr-model")?.addEventListener("click", async () => {
    await settingsManager.downloadOcrModel();
  });
  document.getElementById("btn-close-ocr-model-terminal")?.addEventListener("click", () => {
    settingsManager.closeOcrModelTerminal();
  });
  document.getElementById("btn-update-mineru-config")?.addEventListener("click", async () => {
    await settingsManager.updateMineruConfig();
  });
  document.getElementById("toggle-paddle-ocr")?.addEventListener("change", () => {
    settingsManager.togglePaddleOcrConfig();
  });
  document.getElementById("btn-cancel-delete")?.addEventListener("click", () => {
    fileManager.hideDeleteConfirm();
  });
  document.getElementById("btn-confirm-delete")?.addEventListener("click", async () => {
    await fileManager.confirmDelete();
  });
  document.getElementById("btn-cancel-rename")?.addEventListener("click", () => {
    fileManager.hideRenameDialog();
  });
  document.getElementById("btn-confirm-rename")?.addEventListener("click", async () => {
    await fileManager.confirmRename();
  });
  document.querySelectorAll(".modal-overlay").forEach((overlay) => {
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) {
        overlay.style.display = "none";
      }
    });
  });
}
function getFileManager() {
  return fileManager;
}
function getPreviewManager() {
  return previewManager;
}
function getQuestionManager() {
  return questionManager;
}
function getThemeManager() {
  return themeManager;
}
document.addEventListener("DOMContentLoaded", initApp);
//# sourceMappingURL=index-CPyaURe9.js.map
