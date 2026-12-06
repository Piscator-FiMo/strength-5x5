// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import NumField from './NumField.vue';
import TextField from './TextField.vue';

function mountNum(props: Record<string, unknown>) {
  return mount(NumField, { props: { min: 0, max: 100, ...props }, attachTo: document.body });
}

describe('NumField', () => {
  it('keeps what is being typed when the stored value changes meanwhile', async () => {
    const w = mountNum({ modelValue: 10 });
    const input = w.find('input');
    (input.element as HTMLInputElement).focus();
    await input.setValue('42');
    await w.setProps({ modelValue: 11 }); // another field's save re-renders the page
    expect((input.element as HTMLInputElement).value).toBe('42');
    // (setValue also fired the change event)
    expect(w.emitted('commit')).toEqual([[42]]);
    w.unmount();
  });

  it('follows the stored value when not focused, and re-syncs on blur without typing', async () => {
    const w = mountNum({ modelValue: 10 });
    const input = w.find('input');
    await w.setProps({ modelValue: 12 });
    expect((input.element as HTMLInputElement).value).toBe('12');
    (input.element as HTMLInputElement).focus();
    await w.setProps({ modelValue: 13 });
    await input.trigger('blur');
    expect((input.element as HTMLInputElement).value).toBe('13');
    w.unmount();
  });

  it('reverts invalid input; clearing commits undefined only when optional', async () => {
    const w = mountNum({ modelValue: 10 });
    const input = w.find('input');
    await input.setValue('500');
    expect((input.element as HTMLInputElement).value).toBe('10');
    await input.setValue('');
    expect(w.emitted('commit')).toEqual([[undefined]]);

    const r = mountNum({ modelValue: 10, required: true });
    await r.find('input').setValue('');
    expect(r.emitted('commit')).toBeUndefined();
    expect((r.find('input').element as HTMLInputElement).value).toBe('10');
    w.unmount();
    r.unmount();
  });

  it('accepts a decimal comma', async () => {
    const w = mountNum({ modelValue: 10 });
    await w.find('input').setValue('2,5');
    expect(w.emitted('commit')).toEqual([[2.5]]);
    w.unmount();
  });
});

describe('TextField', () => {
  it('keeps typed text across re-renders and never commits an empty name', async () => {
    const w = mount(TextField, { props: { modelValue: 'Squat' }, attachTo: document.body });
    const input = w.find('input');
    (input.element as HTMLInputElement).focus();
    await input.setValue('Front squat');
    await w.setProps({ modelValue: 'Squat ' });
    expect((input.element as HTMLInputElement).value).toBe('Front squat');
    await input.setValue('  ');
    expect(w.emitted('commit')).toEqual([['Front squat']]);
    expect((input.element as HTMLInputElement).value).toBe('Squat ');
    w.unmount();
  });
});
