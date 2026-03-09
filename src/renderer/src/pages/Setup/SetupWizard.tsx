/**
 * Setup Wizard Component
 *
 * First-time setup flow for factory configuration
 */

import React, { useState } from 'react';
import { useAppStore } from '../../store';
import styles from './SetupWizard.module.css';

interface FactoryFormData {
  name: string;
  industryType: string;
  address: string;
  city: string;
  state: string;
  phone: string;
  email: string;
  gstin: string;
}

export function SetupWizard() {
  const { setFactory } = useAppStore();
  const [step, setStep] = useState(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formData, setFormData] = useState<FactoryFormData>({
    name: '',
    industryType: '',
    address: '',
    city: '',
    state: '',
    phone: '',
    email: '',
    gstin: '',
  });

  const industryTypes = [
    { value: 'textile', label: 'Textile & Garments' },
    { value: 'plastic', label: 'Plastic & Polymers' },
    { value: 'fmcg', label: 'FMCG & Food' },
    { value: 'metal', label: 'Metal & Engineering' },
    { value: 'pharma', label: 'Pharmaceutical' },
    { value: 'electronics', label: 'Electronics' },
    { value: 'other', label: 'Other' },
  ];

  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async () => {
    setIsSubmitting(true);

    try {
      const factory = await window.api.factory.create({
        name: formData.name,
        industry_type: formData.industryType,
        address: formData.address,
        city: formData.city,
        state: formData.state,
        phone: formData.phone,
        email: formData.email,
        gstin: formData.gstin,
      });

      setFactory(factory);
    } catch (error) {
      console.error('Failed to create factory:', error);
      alert('Failed to create factory. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const isStep1Valid = formData.name.trim().length > 0;
  const isStep2Valid = true; // Optional fields

  return (
    <div className={styles.wizard}>
      <div className={styles.container}>
        {/* Header */}
        <div className={styles.header}>
          <div className={styles.logo}>U</div>
          <h1>Welcome to udyogOS</h1>
          <p>Let's set up your factory in a few simple steps</p>
        </div>

        {/* Progress Steps */}
        <div className={styles.progress}>
          <div className={`${styles.step} ${step >= 1 ? styles.active : ''}`}>
            <span className={styles.stepNumber}>1</span>
            <span className={styles.stepLabel}>Factory Info</span>
          </div>
          <div className={styles.stepLine} />
          <div className={`${styles.step} ${step >= 2 ? styles.active : ''}`}>
            <span className={styles.stepNumber}>2</span>
            <span className={styles.stepLabel}>Contact Details</span>
          </div>
          <div className={styles.stepLine} />
          <div className={`${styles.step} ${step >= 3 ? styles.active : ''}`}>
            <span className={styles.stepNumber}>3</span>
            <span className={styles.stepLabel}>Confirm</span>
          </div>
        </div>

        {/* Step 1: Factory Info */}
        {step === 1 && (
          <div className={styles.form}>
            <div className={styles.formGroup}>
              <label htmlFor="name">Factory Name *</label>
              <input
                type="text"
                id="name"
                name="name"
                value={formData.name}
                onChange={handleInputChange}
                placeholder="Enter your factory name"
                autoFocus
              />
            </div>

            <div className={styles.formGroup}>
              <label htmlFor="industryType">Industry Type</label>
              <select
                id="industryType"
                name="industryType"
                value={formData.industryType}
                onChange={handleInputChange}
              >
                <option value="">Select industry type</option>
                {industryTypes.map((type) => (
                  <option key={type.value} value={type.value}>
                    {type.label}
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.formGroup}>
              <label htmlFor="address">Address</label>
              <input
                type="text"
                id="address"
                name="address"
                value={formData.address}
                onChange={handleInputChange}
                placeholder="Factory address"
              />
            </div>

            <div className={styles.formRow}>
              <div className={styles.formGroup}>
                <label htmlFor="city">City</label>
                <input
                  type="text"
                  id="city"
                  name="city"
                  value={formData.city}
                  onChange={handleInputChange}
                  placeholder="City"
                />
              </div>
              <div className={styles.formGroup}>
                <label htmlFor="state">State</label>
                <input
                  type="text"
                  id="state"
                  name="state"
                  value={formData.state}
                  onChange={handleInputChange}
                  placeholder="State"
                />
              </div>
            </div>

            <div className={styles.actions}>
              <button
                className={styles.btnPrimary}
                onClick={() => setStep(2)}
                disabled={!isStep1Valid}
              >
                Continue
              </button>
            </div>
          </div>
        )}

        {/* Step 2: Contact Details */}
        {step === 2 && (
          <div className={styles.form}>
            <div className={styles.formGroup}>
              <label htmlFor="phone">Phone Number</label>
              <input
                type="tel"
                id="phone"
                name="phone"
                value={formData.phone}
                onChange={handleInputChange}
                placeholder="+91 98765 43210"
              />
            </div>

            <div className={styles.formGroup}>
              <label htmlFor="email">Email Address</label>
              <input
                type="email"
                id="email"
                name="email"
                value={formData.email}
                onChange={handleInputChange}
                placeholder="factory@example.com"
              />
            </div>

            <div className={styles.formGroup}>
              <label htmlFor="gstin">GSTIN (Tax ID)</label>
              <input
                type="text"
                id="gstin"
                name="gstin"
                value={formData.gstin}
                onChange={handleInputChange}
                placeholder="22AAAAA0000A1Z5"
              />
            </div>

            <div className={styles.actions}>
              <button
                className={styles.btnSecondary}
                onClick={() => setStep(1)}
              >
                Back
              </button>
              <button
                className={styles.btnPrimary}
                onClick={() => setStep(3)}
                disabled={!isStep2Valid}
              >
                Continue
              </button>
            </div>
          </div>
        )}

        {/* Step 3: Confirm */}
        {step === 3 && (
          <div className={styles.form}>
            <div className={styles.summary}>
              <h3>Review Your Details</h3>

              <div className={styles.summaryItem}>
                <span className={styles.summaryLabel}>Factory Name</span>
                <span className={styles.summaryValue}>{formData.name}</span>
              </div>

              {formData.industryType && (
                <div className={styles.summaryItem}>
                  <span className={styles.summaryLabel}>Industry</span>
                  <span className={styles.summaryValue}>
                    {industryTypes.find((t) => t.value === formData.industryType)
                      ?.label || formData.industryType}
                  </span>
                </div>
              )}

              {formData.address && (
                <div className={styles.summaryItem}>
                  <span className={styles.summaryLabel}>Location</span>
                  <span className={styles.summaryValue}>
                    {[formData.address, formData.city, formData.state]
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                </div>
              )}

              {formData.phone && (
                <div className={styles.summaryItem}>
                  <span className={styles.summaryLabel}>Phone</span>
                  <span className={styles.summaryValue}>{formData.phone}</span>
                </div>
              )}

              {formData.email && (
                <div className={styles.summaryItem}>
                  <span className={styles.summaryLabel}>Email</span>
                  <span className={styles.summaryValue}>{formData.email}</span>
                </div>
              )}
            </div>

            <div className={styles.actions}>
              <button
                className={styles.btnSecondary}
                onClick={() => setStep(2)}
                disabled={isSubmitting}
              >
                Back
              </button>
              <button
                className={styles.btnPrimary}
                onClick={handleSubmit}
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Creating...' : 'Create Factory'}
              </button>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className={styles.footer}>
          <p>Your data is stored locally and works offline.</p>
        </div>
      </div>
    </div>
  );
}
