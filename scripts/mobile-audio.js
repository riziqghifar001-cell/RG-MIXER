(function () {
  'use strict';

  function updateOutputCapability() {
    if (typeof updateOutputSupportUI === 'function') updateOutputSupportUI();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', updateOutputCapability, { once: true });
  } else {
    updateOutputCapability();
  }
})();
