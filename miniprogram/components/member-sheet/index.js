Component({
  properties: { title: String, busy: Boolean, centered: Boolean },
  methods: {
    close() {
      if (!this.data.busy) this.triggerEvent('close');
    },
    blockScroll() {},
  },
});
