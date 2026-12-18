export function buildMockOfficeInitScript(initialDocumentText: string): string {
  return `
    (() => {
      let bodyText = ${JSON.stringify(initialDocumentText)};
      let trackingMode = 'Off';
      const changes = [];

      window.Office = {
        onReady(callback) {
          if (typeof callback === 'function') callback();
          return Promise.resolve({ host: 'Word' });
        },
      };

      window.Word = {
        async run(callback) {
          const context = {
            document: {
              get changeTrackingMode() {
                return trackingMode;
              },
              set changeTrackingMode(mode) {
                trackingMode = mode;
              },
              body: {
                get text() {
                  return bodyText;
                },
                load() {},
                search(searchText) {
                  const found = bodyText.includes(searchText);
                  return {
                    load() {},
                    items: found
                      ? [
                          {
                            text: searchText,
                            load() {},
                            select() {},
                            insertOoxml(ooxml) {
                              changes.push({
                                id: 'tc_' + (changes.length + 1),
                                author: 'Obiter Agent',
                                date: new Date().toISOString(),
                                type: 'Added',
                                text: ooxml,
                                state: 'pending',
                              });
                              return {
                                text: ooxml,
                                load() {},
                                insertText() { return this; },
                                insertComment() {},
                              };
                            },
                            insertText(replacement) {
                              bodyText = bodyText.replace(searchText, replacement);
                              changes.push({
                                id: 'tc_' + (changes.length + 1),
                                author: 'Obiter Agent',
                                date: new Date().toISOString(),
                                type: 'Added',
                                text: replacement,
                                state: 'pending',
                              });
                              return {
                                text: replacement,
                                load() {},
                                insertText() { return this; },
                                insertComment() {},
                              };
                            },
                          },
                        ]
                      : [],
                  };
                },
                getTrackedChanges() {
                  const pending = changes.filter((item) => item.state === 'pending');
                  return {
                    load() {},
                    items: pending.map((item) => ({
                      ...item,
                      accept() { item.state = 'accepted'; },
                      reject() { item.state = 'rejected'; },
                    })),
                  };
                },
              },
              getSelection() {
                return {
                  text: bodyText,
                  load() {},
                  paragraphs: {
                    getFirst() {
                      return { text: bodyText, load() {} };
                    },
                  },
                  insertText(replacement) {
                    bodyText = replacement;
                    return { text: replacement, load() {}, insertText() { return this; } };
                  },
                };
              },
            },
            async sync() {},
          };
          return callback(context);
        },
      };

      window.__obiterMockWordState = () => ({
        bodyText,
        trackingMode,
        pendingChanges: changes.filter((item) => item.state === 'pending').length,
      });
    })();
  `
}
