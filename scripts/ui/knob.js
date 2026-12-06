(function (global) {
  'use strict';

  function bindGenericKnob(elId, min, max, initialValue, defaultValue, onChange) {
    const element = document.getElementById(elId);
    if (!element) return;

    let value = initialValue;
    let startY = 0;
    let startValue = initialValue;

    element.setAttribute('role', 'slider');
    element.setAttribute('tabindex', '0');
    element.setAttribute('aria-valuemin', String(min));
    element.setAttribute('aria-valuemax', String(max));

    function update(valueNow) {
      const normalized = (valueNow - min) / (max - min);
      element.style.transform = `rotate(${-135 + normalized * 270}deg)`;
      element.setAttribute('aria-valuenow', String(Number(valueNow.toFixed(2))));
      element.setAttribute('aria-valuetext', Number(valueNow.toFixed(1)).toString());
      element.title = `Value: ${Number(valueNow.toFixed(1))} • Double-click untuk reset`;
    }

    function setValue(nextValue) {
      value = Math.max(min, Math.min(max, nextValue));
      update(value);
      onChange(value);
    }

    update(value);
    element.onpointerdown = (event) => {
      event.preventDefault();
      element.setPointerCapture(event.pointerId);
      startY = event.clientY;
      startValue = value;
    };
    element.onpointermove = (event) => {
      if (!element.hasPointerCapture(event.pointerId)) return;
      const delta = startY - event.clientY;
      setValue(startValue + (delta / 110) * (max - min));
    };
    element.ondblclick = () => setValue(defaultValue);
    element.onkeydown = (event) => {
      const step = (max - min) * (event.shiftKey ? 0.1 : 0.01);
      let nextValue;
      if (event.key === 'ArrowUp' || event.key === 'ArrowRight') nextValue = value + step;
      else if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') nextValue = value - step;
      else if (event.key === 'Home') nextValue = min;
      else if (event.key === 'End') nextValue = max;
      else return;
      event.preventDefault();
      setValue(nextValue);
    };
  }

  global.RGKnob = Object.freeze({ bindGenericKnob });
})(window);
