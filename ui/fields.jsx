import React, { createContext, useContext, useId, useState } from 'react'

const FieldErrors = createContext({})

export function Field({ label, optional, hint, className, children }) {
  const id = useId()
  const error = useContext(FieldErrors)[children.props.name]
  return (
    <div className={className}>
      <label htmlFor={id}>
        {label}
        {optional && <small> optional</small>}
      </label>
      {React.cloneElement(children, {
        id,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': error || hint ? id + '-feedback' : undefined,
      })}
      {(error || hint) && (
        <span
          id={id + '-feedback'}
          className={error ? 'field-error' : 'field-hint'}
          role={error ? 'alert' : undefined}
        >
          {error || hint}
        </span>
      )}
    </div>
  )
}

// Show all problems on submit, then recheck the flagged fields as the user edits.
// Forms without a custom validator keep the browser's constraint validation.
export function EntryForm({ validate, onSave, children, ...props }) {
  const [errors, setErrors] = useState({})
  function submit(event) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    function report(issues) {
      setErrors(issues)
      const first = Array.from(form.elements).find((field) => issues[field.name])
      if (first) requestAnimationFrame(() => first.focus())
      return Object.keys(issues).length > 0
    }
    if (validate && report(validate(data, form))) return
    onSave(data, report)
  }
  function recheck(event) {
    if (!Object.keys(errors).length) return
    const form = event.currentTarget
    const current = validate?.(new FormData(form), form) || {}
    const remaining = {}
    for (const name of Object.keys(errors)) {
      if (current[name]) remaining[name] = current[name]
      else if (name === 'photo' && event.target.name !== name) remaining[name] = errors[name]
    }
    setErrors(remaining)
  }
  return (
    <form {...props} noValidate={!!validate} onSubmit={submit} onChange={recheck}>
      <FieldErrors.Provider value={errors}>{children}</FieldErrors.Provider>
    </form>
  )
}

export const phoneNumber = (value) => value.replace(/[ ()-]/g, '').replace(/^0/, '+254')

export function accountErrors(data, form) {
  const errors = {}
  const { name, password, confirm, email, phone, token, slot, pin, confirmPin } =
    Object.fromEntries(data)
  if (name !== undefined && !name.trim())
    errors.name = confirm !== undefined ? 'Enter your name.' : 'Enter the worker’s name.'
  if (password !== undefined && password.length < 10)
    errors.password = password ? 'Use at least 10 characters.' : 'Enter your password.'
  if (confirm !== undefined && (!confirm || confirm !== password))
    errors.confirm = confirm
      ? 'The passwords don’t match. Enter the same password again.'
      : 'Repeat your password.'
  if (email !== undefined && (!email.trim() || form.elements.email.validity.typeMismatch))
    errors.email = 'Enter an email address like name@example.com.'
  if (phone !== undefined && !/^\+[1-9][0-9]{7,14}$/.test(phoneNumber(phone)))
    errors.phone =
      'Enter a Kenyan number starting with 0 or include the country code, such as +254 700 000 000.'
  if (token !== undefined && !/^\d{4,10}$/.test(token))
    errors.token = 'Enter the 4 to 10 digits from the text message.'
  if (form.elements.slot && !slot) errors.slot = 'Choose the worker number the farm owner gave you.'
  if (pin !== undefined && !/^\d{4}$/.test(pin)) errors.pin = 'Enter exactly 4 digits.'
  if (confirmPin !== undefined && (!confirmPin || confirmPin !== pin))
    errors.confirmPin = confirmPin
      ? 'The PINs don’t match. Enter the same PIN again.'
      : 'Repeat the 4-digit PIN.'
  return errors
}
