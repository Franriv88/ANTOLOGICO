import { useState, useRef, useCallback } from 'react';
import { provinciaPorClave } from '../lib/provincias';

const INITIAL_VB = { x: 250, y: -10, w: 460, h: 980 };
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 4;

const PROVINCES = [
  { id: 'AR-Y', name: 'Jujuy', label: 'Jujuy',
    d: 'M445.56,7.02L444.52,12.25L442.3,16.94L444.57,26.98L446.18,28.19L448.75,28.34L449.54,29.58L448.75,34.17L451.06,36.35L452.32,39.88L453.87,40.53L456.89,39.15L459.45,40.5L461.23,42.52L463.48,40.47L467.63,40.54L468.14,56.59L467.69,58.26L464.46,62.36L462.63,62.53L460.16,64.15L458.06,67.09L453.67,63.18L452.02,66.34L450.98,66.63L447.06,64.46L443.5,64.34L436.94,62.05L433.39,56.92L432.94,53.94L430.36,51.99L428.84,52.24L427.27,49.03L428.17,45.64L428.18,41.65L424.13,38.48L419.73,37.53L418.98,41.49L419.76,44.16L419.58,46.95L416.98,55.32L416.43,56.15L412.81,55.54L409.03,53.79L404.42,48.48L400.48,45.94L402.67,37.8L405.95,28.53L401.95,24.23L403.25,21.81L405.69,19.78L405.48,17.17L410.9,14.87L411.73,10.16L420.29,7.54L421.13,6.6L422.68,0L426.15,0.82L429.46,3.21L433.32,7.39Z' },
  { id: 'AR-A', name: 'Salta', label: 'Salta',
    d: 'M484.76,92.33L473.25,92.16L467.31,90.19L462.22,101.42L460.96,105.97L453.96,105.78L451.07,107.33L443.77,104.67L442.91,102.52L440.06,103.56L435.2,102.42L433.97,107.97L424.5,106.21L421.97,106.19L419.95,109.66L418.31,109.47L416.28,107.15L413.43,101.69L410.62,98.04L410.27,93.83L411.61,92.73L415.17,92.57L417.02,91.17L417.57,88.03L415.32,82.87L388.32,83.21L373.46,80.29L376.31,79.29L371.68,71.11L375.54,64.41L377.11,64.25L378.54,61.88L398.62,52.84L400.48,45.94L404.42,48.48L409.03,53.79L412.81,55.54L416.43,56.15L416.98,55.32L419.58,46.95L419.76,44.16L418.98,41.49L419.73,37.53L424.13,38.48L428.18,41.65L428.17,45.64L427.27,49.03L428.84,52.24L430.36,51.99L432.94,53.94L433.39,56.92L436.94,62.05L443.5,64.34L447.06,64.46L450.98,66.63L452.02,66.34L453.67,63.18L458.06,67.09L460.16,64.15L462.63,62.53L464.46,62.36L467.69,58.26L468.14,56.59L467.63,40.54L463.48,40.47L461.23,42.52L459.45,40.5L456.89,39.15L453.87,40.53L452.32,39.88L451.06,36.35L448.75,34.17L449.54,29.58L448.75,28.34L446.18,28.19L444.57,26.98L442.3,16.94L444.52,12.25L445.56,7.02L450.39,7.33L458.64,9.82L459.64,10.94L460.09,14.45L461.5,16.95L461.69,20.02L465.01,24.49L465.48,20.05L466.72,16.91L468.83,14.48L472.89,4.81L497.48,4.73L498.02,7.51L503.95,13.55L507.89,15.9L507.98,33.15L507.93,55.15L508.05,61.79L501.23,70.93Z' },
  { id: 'AR-T', name: 'Tucumán', label: 'Tucumán',
    d: 'M446.02,147.48L444.06,147.55L442.24,146.23L438.69,148.94L437.35,150.96L435.54,148.99L434.43,145.3L431.46,144.76L429.44,141.28L428.16,135.62L425.71,133.62L423.71,133.07L424.74,130.66L430.71,122.78L430.74,117.75L427.34,115.16L423.15,114L423.08,110.32L424.5,106.21L433.97,107.97L435.2,102.42L440.06,103.56L442.91,102.52L443.77,104.67L451.07,107.33L453.96,105.78L460.96,105.97L460.11,111.22L460.74,117.11L458.75,117.16L457,120.14L453.78,129.56L452.18,133L451.07,133.29L448.35,136.63L448.29,140.81L449.67,144.26L448.15,146.94Z' },
  { id: 'AR-K', name: 'Catamarca', label: 'Catamarca',
    d: 'M446.02,147.48L447.98,156.39L447.99,161.74L445.77,164.65L447.75,168.04L448.18,175.92L448.9,181.83L452.3,188.59L450.46,189.04L451.32,196.25L446.93,201.25L434.89,186.75L433.23,184.39L431.99,180.22L425.22,173.92L420.02,171.1L419.24,167.29L416.98,162.09L415.35,160.49L407.1,156.98L405.52,156.65L403.66,158.29L398.01,158.01L394.42,155.64L392.06,159.02L387.57,158.15L385.54,153.71L381.07,152.57L374.35,149.45L374.7,144.3L373.2,143.18L367.68,143.86L364.98,144.66L359.58,144.13L360.61,140.58L364.33,134.01L364.88,130.95L366.43,127.97L369.96,128.46L377.02,125.62L377.8,122.91L371.32,112.93L372.16,107.48L375.34,104.49L373.13,93.76L371.04,88.41L371.57,84.73L373.46,80.29L388.32,83.21L415.32,82.87L417.57,88.03L417.02,91.17L415.17,92.57L411.61,92.73L410.27,93.83L410.62,98.04L413.43,101.69L416.28,107.15L418.31,109.47L419.95,109.66L421.97,106.19L424.5,106.21L423.08,110.32L423.15,114L427.34,115.16L430.74,117.75L430.71,122.78L424.74,130.66L423.71,133.07L425.71,133.62L428.16,135.62L429.44,141.28L431.46,144.76L434.43,145.3L435.54,148.99L437.35,150.96L438.69,148.94L442.24,146.23L444.06,147.55Z' },
  { id: 'AR-G', name: 'Santiago del Estero', label: 'Sgo. del Estero',
    d: 'M446.02,147.48L448.15,146.94L449.67,144.26L448.29,140.81L448.35,136.63L451.07,133.29L452.18,133L453.78,129.56L457,120.14L458.75,117.16L460.74,117.11L460.11,111.22L460.96,105.97L462.22,101.42L467.31,90.19L473.25,92.16L484.76,92.33L499.02,92.44L521.58,92.39L521.73,120.42L521.7,149.73L517.98,174.66L513.45,203.71L509.71,193.93L489.22,194.22L484.93,193.96L483.48,191.57L480.36,190.62L475.62,190.88L471.45,188.68L470.64,186.7L465.68,185.16L452.3,188.59L448.9,181.83L448.18,175.92L447.75,168.04L445.77,164.65L447.99,161.74L447.98,156.39Z' },
  { id: 'AR-P', name: 'Formosa', label: 'Formosa',
    d: 'M507.93,55.15L507.98,33.15L507.89,15.9L509.88,17.2L511.97,22.68L514.8,26.07L515.57,28.6L520.66,32.55L520.95,34.04L524.24,35.54L527.37,38.42L530.79,40.12L534.8,42.96L537,47.8L545.68,49.8L546.48,51.04L552.99,53.25L558.28,52.56L570.69,60.83L573.58,64.05L582.33,68.79L585.19,71.1L593.04,72.98L595.16,75.59L598.89,75.78L605.51,78.42L608.09,80.51L610.92,85.71L612.58,87.01L612.13,89.66L608.36,94.17L605.04,99.51L605.93,100.56L599.7,105.65L599.99,106.87L598.27,110.86L598.11,113.82L598.89,116.62L595.94,121.93L595.15,122.24L592.7,120.89L588.26,116.17L583.83,112.81L581.53,110.13L576.36,108.62L572.47,108.14L571.19,104.64L566.44,103.79L565.71,100.94L562.06,96.2L555.15,92.49L553.92,88.32L550.48,84.71L548.05,81.33L541.42,78.04L534.98,72.46L532.77,68.4L527.34,67.19L522.95,63.99L521.91,62.17L519.37,60.44Z' },
  { id: 'AR-H', name: 'Chaco', label: 'Chaco',
    d: 'M584.12,149.7L566.64,149.74L550.51,149.77L521.7,149.73L521.73,120.42L521.58,92.39L499.02,92.44L484.76,92.33L501.23,70.93L508.05,61.79L507.93,55.15L519.37,60.44L521.91,62.17L522.95,63.99L527.34,67.19L532.77,68.4L534.98,72.46L541.42,78.04L548.05,81.33L550.48,84.71L553.92,88.32L555.15,92.49L562.06,96.2L565.71,100.94L566.44,103.79L571.19,104.64L572.47,108.14L576.36,108.62L581.53,110.13L583.83,112.81L588.26,116.17L592.7,120.89L595.15,122.24L592.56,124.74L588.57,129.8L589.64,132.84L587.06,134.24L584.23,136.73L584.97,142.49Z' },
  { id: 'AR-N', name: 'Misiones', label: 'Misiones',
    d: 'M647.38,133.22L650.02,135.04L652.49,135.8L655.37,133.47L656.52,127.81L659.36,124.72L663.01,123.48L667.28,120.23L669.61,119.37L670.06,117.41L671.95,116.66L675.21,111.05L676.36,105.83L675.93,100.03L677.15,99.23L676.74,92.07L678.43,90.17L680.48,91.69L683.52,89.8L686.5,89.96L688.03,88.37L692.82,91.71L694.2,95.78L694.17,99.42L697.72,105.32L698.04,106.7L696.69,109.48L696.16,117.59L696.97,122.18L694.58,128.23L690.25,129.75L687.2,132.18L684.25,135.5L678.79,137.13L675.37,138.72L672.58,138.24L670.51,143.04L668.03,145.61L664.57,146.16L661.47,147.79L658.7,151.87L654.8,153.21L652.07,151L650.26,147.78L649.91,144.3L648.14,139.83L646.42,136.88Z' },
  { id: 'AR-W', name: 'Corrientes', label: 'Corrientes',
    d: 'M566.75,208.3L566.33,206.63L568.53,200.28L566.54,196.11L567.95,190.51L568.39,184.55L570.29,180.51L572.9,179.29L576.63,175.4L579.15,165.41L579.72,160.26L579.47,154.16L583.37,152.14L584.12,149.7L584.97,142.49L584.23,136.73L587.06,134.24L589.64,132.84L591.81,132.15L602.63,131.7L608.78,132.6L611.25,134.19L618.25,135.66L623.05,137.16L627.36,135.37L630.62,137.49L634.59,136.19L637.91,139.44L640.61,136.58L640.76,134.63L643.47,132.71L647.38,133.22L646.42,136.88L648.14,139.83L649.91,144.3L650.26,147.78L652.07,151L654.8,153.21L651.71,156.08L652.47,158.73L648.96,158.89L646.38,163.66L642.9,167.83L640.59,169.03L637.27,176.35L632.95,178.98L631.4,183.21L622.47,193.75L618.62,194.85L617.62,199.2L614.09,203.09L611.44,204.43L610.11,208.73L605.74,212.4L605.28,214.91L607.1,218.72L603.03,214.91L600.28,209.55L597.84,206.07L590.33,203.69L587.89,203.88L583.81,205.51L580.4,204.95L575.74,208.38L572.31,207.48Z' },
  { id: 'AR-S', name: 'Santa Fe', label: 'Santa Fe',
    d: 'M552.67,283.45L552.93,285.02L550.02,288.99L548.64,293.15L546.33,293.42L544.43,291.85L540.6,291.13L538.83,293.48L521.69,312.95L496.68,313.09L508.36,294.04L516.77,280.18L520.48,276.94L521.21,272.43L519.02,268.32L517.65,263.75L514.64,260.23L513.42,256.89L510.6,254.32L510.7,248.7L510,243.68L512.47,241.59L518.7,218.22L515.22,216.86L511.22,214.03L512.29,211.17L513.45,203.71L517.98,174.66L521.7,149.73L550.51,149.77L566.64,149.74L584.12,149.7L583.37,152.14L579.47,154.16L579.72,160.26L579.15,165.41L576.63,175.4L572.9,179.29L570.29,180.51L568.39,184.55L567.95,190.51L566.54,196.11L568.53,200.28L566.33,206.63L566.75,208.3L568.24,210.69L568.17,215.97L564.84,221.9L559.39,230.31L557.73,232.07L555.94,236.01L549.64,242.91L544.91,244.06L543.6,254.89L544.27,259.16L542.83,263.47L542.9,266.59L544.05,272.9L547.4,279.61L551.51,281.79Z' },
  { id: 'AR-E', name: 'Entre Ríos', label: 'Entre Ríos',
    d: 'M552.67,283.45L551.51,281.79L547.4,279.61L544.05,272.9L542.9,266.59L542.83,263.47L544.27,259.16L543.6,254.89L544.91,244.06L549.64,242.91L555.94,236.01L557.73,232.07L559.39,230.31L564.84,221.9L568.17,215.97L568.24,210.69L566.75,208.3L572.31,207.48L575.74,208.38L580.4,204.95L583.81,205.51L587.89,203.88L590.33,203.69L597.84,206.07L600.28,209.55L603.03,214.91L607.1,218.72L607.31,222.17L604.6,232.07L602.77,235.83L601.14,237.32L603.09,239.18L603.27,241L601.99,245.37L598.49,248.09L599.67,250.62L598.88,254.85L600.65,257.38L600.65,259.22L598.03,263.38L597.97,265.59L599.58,275.29L599.66,277.93L598.02,279.23L593.56,279.28L593.53,283.58L591.77,287.44L590.85,294.04L591.22,296.95L592.66,298.98L593.06,303.25L589.79,304.44L580.3,298.55L575.85,297.69L571.37,295.79L570.07,294.05L567.81,294.63L564.38,292.95L561.65,290.22L556.73,287.21Z' },
  { id: 'AR-F', name: 'La Rioja', label: 'La Rioja',
    d: 'M446.93,201.25L440.93,203.3L438.28,209.87L435.25,220.02L432.94,226.72L433.11,247.85L430.7,248.37L426.59,247.49L423.48,248.78L419.91,249.17L415.23,248.69L411.87,247.62L409.21,242.38L404.98,238.78L403.61,234.3L404.66,227.28L403.15,226.1L404.19,222.49L402.11,218.37L400.34,217.1L397.69,213.45L393.57,209.32L391.72,205.67L383.86,198.94L383.27,197.53L377.22,192.52L373.81,190.95L369.02,189.72L362.7,190.59L361.63,188.99L363.28,179.4L364.61,177.21L364.09,172.92L359.82,168.59L358.79,165.1L354.61,161.61L347.88,159.67L350.58,157.51L354.54,152.84L355.74,149.64L357.99,148.98L359.58,144.13L364.98,144.66L367.68,143.86L373.2,143.18L374.7,144.3L374.35,149.45L381.07,152.57L385.54,153.71L387.57,158.15L392.06,159.02L394.42,155.64L398.01,158.01L403.66,158.29L405.52,156.65L407.1,156.98L415.35,160.49L416.98,162.09L419.24,167.29L420.02,171.1L425.22,173.92L431.99,180.22L433.23,184.39L434.89,186.75Z' },
  { id: 'AR-J', name: 'San Juan', label: 'San Juan',
    d: 'M334.99,258.81L333.48,258.14L332.7,253.04L334.54,251.9L335.14,249.21L333.68,247.77L330.92,247.41L327.5,239.57L328.08,233.38L328.94,229.21L330.46,227.56L332.42,227.52L333.88,225.9L333.08,223.39L334.45,216.94L337.41,210.88L341.68,209.18L344.07,203.39L341.98,199.75L342.15,192.52L341.02,191.06L341.1,188.04L339.58,183.44L339.7,181.9L342.49,178.09L343.88,177.93L346.39,169.56L345.89,166.37L347.57,164.02L347.88,159.67L354.61,161.61L358.79,165.1L359.82,168.59L364.09,172.92L364.61,177.21L363.28,179.4L361.63,188.99L362.7,190.59L369.02,189.72L373.81,190.95L377.22,192.52L383.27,197.53L383.86,198.94L391.72,205.67L393.57,209.32L397.69,213.45L400.34,217.1L402.11,218.37L404.19,222.49L403.15,226.1L404.66,227.28L403.61,234.3L404.98,238.78L409.21,242.38L411.87,247.62L406.6,247.99L398.27,246.89L397.48,247.95L397.52,259.34L398.08,261.1L395.97,258.51L393.45,257.47L388.04,257.11L383.6,252.56L379.14,253.59L373.84,252.98L373.13,255.48L368.04,254.73L363.71,252.64L361.81,252.9L359.5,250.11L352.54,252.12L349.12,253.77L347.63,257.51L340.9,258.7Z' },
  { id: 'AR-X', name: 'Córdoba', label: 'Córdoba',
    d: 'M447.83,329.58L447.87,305.3L446.87,282.04L449.59,276.75L452.49,265.16L451.6,258.94L445.45,259.23L444.28,253.78L442.94,252.31L435.81,248L433.11,247.85L432.94,226.72L435.25,220.02L438.28,209.87L440.93,203.3L446.93,201.25L451.32,196.25L450.46,189.04L452.3,188.59L465.68,185.16L470.64,186.7L471.45,188.68L475.62,190.88L480.36,190.62L483.48,191.57L484.93,193.96L489.22,194.22L509.71,193.93L513.45,203.71L512.29,211.17L511.22,214.03L515.22,216.86L518.7,218.22L512.47,241.59L510,243.68L510.7,248.7L510.6,254.32L513.42,256.89L514.64,260.23L517.65,263.75L519.02,268.32L521.21,272.43L520.48,276.94L516.77,280.18L508.36,294.04L496.68,313.09L485.12,313.01L485.08,329.58L458.17,329.52Z' },
  { id: 'AR-D', name: 'San Luis', label: 'San Luis',
    d: 'M398.08,261.1L397.52,259.34L397.48,247.95L398.27,246.89L406.6,247.99L411.87,247.62L415.23,248.69L419.91,249.17L423.48,248.78L426.59,247.49L430.7,248.37L433.11,247.85L435.81,248L442.94,252.31L444.28,253.78L445.45,259.23L451.6,258.94L452.49,265.16L449.59,276.75L446.87,282.04L447.87,305.3L447.83,329.58L447.8,356.46L414.34,356.4L413.94,355.58L416.49,342.5L416.74,332.95L416.02,327.85L414.89,324.49L411.59,319.02L410.1,313.29L409.83,309.22L411.24,307.23L411.08,303.23L407.25,298.2L406.39,295.45L402.62,288L401.76,282.45L401.66,276.19L401.06,274.99L401.63,270.97L400.52,268.36L398.72,261.66Z' },
  { id: 'AR-M', name: 'Mendoza', label: 'Mendoza',
    d: 'M331.05,360.08L331.67,358.44L331.34,353.51L332.81,351.3L331.18,346.55L331.67,343.32L331.1,339.28L328.3,337.46L328.51,335.14L332.39,333.4L332.42,329.64L335.25,320.51L339.34,313.57L339.19,310.81L342.78,310.33L344.33,309.18L342.41,297.14L343.19,291.27L345.26,286.86L344.63,284.03L341.92,283.03L340.33,284.54L338.24,281.43L338.16,278.1L340.48,273.51L337.17,270.47L336.6,267.05L337.13,263.9L334.99,258.81L340.9,258.7L347.63,257.51L349.12,253.77L352.54,252.12L359.5,250.11L361.81,252.9L363.71,252.64L368.04,254.73L373.13,255.48L373.84,252.98L379.14,253.59L383.6,252.56L388.04,257.11L393.45,257.47L395.97,258.51L398.08,261.1L398.72,261.66L400.52,268.36L401.63,270.97L401.06,274.99L401.66,276.19L401.76,282.45L402.62,288L406.39,295.45L407.25,298.2L411.08,303.23L411.24,307.23L409.83,309.22L410.1,313.29L411.59,319.02L414.89,324.49L416.02,327.85L416.74,332.95L416.49,342.5L413.94,355.58L414.34,356.4L396.4,356.42L377.76,356.37L378.67,360.81L378.63,399.16L373.81,397.47L367.22,393.76L364.96,394.23L361.64,392.89L360.49,389.61L356.53,387.79L352.16,388.51L348.39,387.81L344.46,383.69L344.89,379.51L341.95,377.55L341.42,375.68L335.81,370.75L334.89,366.98L331.97,364.91L332.51,362.01Z' },
  { id: 'AR-L', name: 'La Pampa', label: 'La Pampa',
    d: 'M484.98,448.34L482.4,448.01L474.2,441.98L471.91,439.78L466,436.57L461.61,435.11L454.03,433.98L446.1,433.65L441.54,434.64L436.87,433.03L435.02,434.1L428.09,431.76L422.45,431.28L419.49,431.91L415.56,430.77L414.58,427.69L410.46,425.1L406.66,423.86L402.98,420.82L402.22,417.55L394.56,418.65L391.83,416.86L390.55,414.06L386.94,411.99L387.01,409.17L389.29,407.44L390.43,404.15L389.04,401.29L386.02,399.76L378.63,399.16L378.67,360.81L377.76,356.37L396.4,356.42L414.34,356.4L447.8,356.46L447.83,329.58L458.17,329.52L485.08,329.58L484.96,358.35L485.03,442.55Z' },
  { id: 'AR-C', name: 'Ciudad Autónoma de Buenos Aires', label: 'CABA',
    d: 'M595.29,319.76L592.68,321.21L591.21,319.12L592.59,317.27Z' },
  { id: 'AR-B', name: 'Buenos Aires', label: 'Buenos Aires',
    d: 'M517.69,446.02L514.02,443.85L513.62,441.63L517.76,443.11ZM592.59,317.27L591.21,319.12L592.68,321.21L595.29,319.76L599.28,322.79L607.33,326.29L613.88,330.78L617.4,333.68L620.63,338.1L621.91,342.12L616.52,350.5L616.51,355.39L617.96,358.97L622.45,364.13L626.21,366.39L629.78,364.67L631.34,367.5L631.94,372.19L632.17,380.15L622.93,396.06L614.16,406.49L612.1,415.04L606.45,419.35L596.28,424.7L586.09,427.91L580.29,430.46L575.14,431.42L561.1,434.77L541.09,438.38L533.69,439.12L528.69,438.6L525.41,439.52L519.34,438.76L514.85,437.55L510.8,433.99L507.66,433.25L507.01,435.19L509.26,437.91L507.99,441.36L508.19,446.48L509.34,448.7L513.85,453.51L512.8,462.85L509.62,463.09L508.59,464.43L507.28,473.49L504.66,476.16L506.14,480.63L509.94,484.75L510.42,486.49L508.34,492.37L499.46,497.63L498.48,497.65L495.09,492.33L490.87,489.03L485.57,488.12L484.99,486.31L485.02,458.68L484.98,448.34L485.03,442.55L484.96,358.35L485.08,329.58L485.12,313.01L496.68,313.09L521.69,312.95L538.83,293.48L540.6,291.13L544.43,291.85L546.33,293.42L548.64,293.15L550.02,288.99L552.93,285.02L552.67,283.45L556.73,287.21L561.65,290.22L564.38,292.95L567.81,294.63L570.07,294.05L571.37,295.79L575.85,297.69L580.3,298.55L589.79,304.44L593.06,303.25L594.44,304.31L594.61,307.89L591.95,311.62Z' },
  { id: 'AR-Q', name: 'Neuquén', label: 'Neuquén',
    d: 'M331.05,360.08L332.51,362.01L331.97,364.91L334.89,366.98L335.81,370.75L341.42,375.68L341.95,377.55L344.89,379.51L344.46,383.69L348.39,387.81L352.16,388.51L356.53,387.79L360.49,389.61L361.64,392.89L364.96,394.23L367.22,393.76L373.81,397.47L378.63,399.16L378.58,423.41L378.53,438.29L370.66,442.53L369.22,445.39L366.46,447.65L363.51,452.55L356.64,455.82L354.15,459.65L342.86,465.04L340.63,467.41L340.54,472.74L338.94,477.62L336.39,481.09L331.87,482.52L329.26,481.85L325.58,484.15L322.72,484.34L318.97,486.33L315.99,490.29L317.71,494.06L315.1,497.92L312.35,499.05L306.81,497.29L299.66,496.6L299.86,493.74L297.67,488.38L299.66,485.97L301.4,479.22L303.93,477.08L300.56,473.35L301.14,470.79L303.87,468.86L304.6,466.09L303.03,459.73L302.95,456.87L307.68,456.09L309.97,445.93L309.3,438.04L310.57,436.02L316.32,432.57L319.64,432.1L321.48,430.44L322.27,426.68L319.08,422.76L318.17,417.52L318.5,413.14L314.52,402.78L315.77,399.79L316.08,396.23L314.16,391.91L315.99,386.75L314.39,379.39L317.71,369.52L319.49,369.61L324.87,367.64L324.92,363.73L327.46,360.86Z' },
  { id: 'AR-R', name: 'Río Negro', label: 'Río Negro',
    d: 'M301.84,525.48L301.22,521.4L298.45,515.27L299.86,512.27L298.79,506.64L299.61,503.29L299.66,496.6L306.81,497.29L312.35,499.05L315.1,497.92L317.71,494.06L315.99,490.29L318.97,486.33L322.72,484.34L325.58,484.15L329.26,481.85L331.87,482.52L336.39,481.09L338.94,477.62L340.54,472.74L340.63,467.41L342.86,465.04L354.15,459.65L356.64,455.82L363.51,452.55L366.46,447.65L369.22,445.39L370.66,442.53L378.53,438.29L378.58,423.41L378.63,399.16L386.02,399.76L389.04,401.29L390.43,404.15L389.29,407.44L387.01,409.17L386.94,411.99L390.55,414.06L391.83,416.86L394.56,418.65L402.22,417.55L402.98,420.82L406.66,423.86L410.46,425.1L414.58,427.69L415.56,430.77L419.49,431.91L422.45,431.28L428.09,431.76L435.02,434.1L436.87,433.03L441.54,434.64L446.1,433.65L454.03,433.98L461.61,435.11L466,436.57L471.91,439.78L474.2,441.98L482.4,448.01L484.98,448.34L485.02,458.68L484.99,486.31L485.57,488.12L490.87,489.03L495.09,492.33L498.48,497.65L490.37,500.93L475.81,500.89L471.75,497.81L455.79,491.42L454.59,488.49L450.08,488.28L446.88,491.76L445.8,496L446.06,498.91L448.27,509.08L449.91,511.33L449.13,514.93L449.85,518.67L448.15,523.33L448.36,525.78L446.81,525.47L374.32,526.88Z' },
  { id: 'AR-U', name: 'Chubut', label: 'Chubut',
    d: 'M304.35,647.19L304.24,643.55L301.97,642.46L301.13,638.7L302.04,633.36L308.23,630.83L311.93,625.46L311.25,623.17L305.71,615.23L302.25,614.05L295.12,612.96L295.54,608.4L300.06,609.58L304.16,609.29L307.12,608.09L311.03,609.92L313.52,608.18L313.38,605.61L316.08,601.68L314.18,598.46L309.68,597.54L301.42,597.77L301.41,587.88L304.27,582.78L300.79,578.14L303.08,575.9L303.11,573.25L297.99,568.77L298.86,564.92L302.42,563.51L302.28,560.44L300.18,559.14L296.6,558.81L293.59,555.33L294.35,550.82L293.54,542.96L295.6,536.38L293.73,533.91L295.74,529.88L298.61,530.68L302.56,528.29L301.84,525.48L374.32,526.88L446.81,525.47L448.36,525.78L449.43,528.2L452.41,531.07L458.39,533.07L461.44,533.32L458.46,537.51L461.72,538.66L468.64,538.38L470.57,536.64L469.77,533.35L465.19,533.21L474.4,528.51L477.45,528.43L480.64,535.28L480.81,543.68L479.73,548.14L478.5,549.66L470.2,551.75L466.17,548.44L467.25,544.58L464.67,541.77L461.67,540.48L458.08,540.83L453.23,544.28L450.74,545.05L449.95,549.03L453.98,550.42L458.61,553.4L465.12,554.9L458.66,558.65L454.77,559.63L448.99,564.5L446.83,568.95L442.57,575.06L442.8,580.07L444.72,588.71L442.97,591.64L444.27,594.87L441.25,601.26L436.67,604.18L434.65,607.11L434.13,610.73L437.97,612.67L436.36,616.63L434.66,617.31L431.29,615.58L423.85,614.9L416.52,618.61L415.45,620.88L409.18,622.58L406.18,624.73L401.99,632.36L399.44,634.55L397.63,640.78L393.18,647.22Z' },
  { id: 'AR-Z', name: 'Santa Cruz', label: 'Santa Cruz',
    d: 'M304.35,647.19L393.18,647.22L392.43,652.8L394.3,660.56L398.57,667.02L403.79,671.25L409.94,678.65L412.32,680.35L416.77,680.46L425.65,681.94L428.08,681.15L432.76,685.27L433.69,689.63L433.2,696.29L429.94,705.16L432.48,709.19L428.56,710.13L428.63,714.42L426.38,714.66L421.69,719.38L417.63,724.45L412.79,726.35L409.78,730.12L404.58,732.14L400.62,738.51L397.12,740.87L393.16,745.75L392.53,750.11L388.67,755.43L390.16,757.07L390.87,761.92L388.73,774.82L382.75,780.58L375.82,782.61L375.41,784.27L366.14,788.54L360.74,795.96L359.02,803.6L359.19,807.65L358,811.33L359.32,817.96L363.24,831.36L360.5,832.67L363.9,837.04L369.05,848.42L374.47,856.34L375.72,859.3L365.96,857.6L362.4,854.97L357.1,852.73L352.12,852.74L340.37,847.5L298.54,847.48L297.46,842.47L294.67,839.28L290.25,836.87L287.82,830.44L289.81,826.42L291.12,820.77L287.93,816.24L290.77,812.85L291.27,807.43L289.17,803.18L290.15,800.46L285.83,798.74L283.74,800.7L279.82,799.35L273.56,804.22L270.84,803.46L269.7,798.57L268.87,790.23L267.07,786.14L263.27,783.14L264.42,778.14L262.58,776.07L264.93,770.98L263.43,764.7L261.96,762.53L264.53,754.81L271.73,754.57L270.84,751.81L275.09,743.68L279.49,742.33L284.5,736.96L283.37,727.61L283.94,726.38L290.19,722.79L289.54,713.94L286.12,711L284.87,708.62L287.2,702.28L289.37,698.22L289.72,692.72L293.1,692.23L296.2,687.92L299.14,686.48L299.59,683.48L297.1,680.1L297.91,673.11L300.65,672.15L303.44,669.49L303.79,664.25L302.6,660.82L301.7,650.9Z' },
  { id: 'AR-V', name: 'Tierra del Fuego', label: 'T. del Fuego',
    d: 'M382.63,952.21L378.72,951.06L372.82,952.55L370.18,949.97L370.33,920.28L370.44,893.65L370.56,870.92L376.82,879.69L378.46,883.54L375.52,884.06L372.2,888.17L372.2,891.93L374.67,894.24L380.16,894L382.19,897.81L384.74,905.85L393.16,914.09L393.64,917.32L398.11,921.43L412.85,931.53L415.82,935.77L422.56,940.5L432.06,945.02L434.99,945.61L442.5,944.19L446.66,944.86L442.05,955.28L436.53,955.42L429.24,954.16L427.63,956.3L420.15,957.36L418.09,960L413.56,958.96L409.87,955.73L405.72,954.54L395.27,953.36L390.34,953.72ZM456.76,954.49L455.18,952.04L464.22,947.68L471.35,949.61L465.97,951.97L462.35,951.92Z' },
];

const PROVINCE_ALIASES = {
  'buenos aires f.d.': 'Ciudad Autónoma de Buenos Aires',
  'capital federal': 'Ciudad Autónoma de Buenos Aires',
  'caba': 'Ciudad Autónoma de Buenos Aires',
  'c.a.b.a.': 'Ciudad Autónoma de Buenos Aires',
  'distrito federal': 'Ciudad Autónoma de Buenos Aires',
  'buenos aires f.d': 'Ciudad Autónoma de Buenos Aires',
  'sgo. del estero': 'Santiago del Estero',
  'sgo del estero': 'Santiago del Estero',
  't. del fuego': 'Tierra del Fuego',
  'tierra del fuego, antartida e islas del atlantico sur': 'Tierra del Fuego',
};

const PROVINCE_CENTERS = {
  'Ciudad Autónoma de Buenos Aires': { cx: 594, cy: 319 },
  'Buenos Aires': { cx: 540, cy: 390 },
  'Córdoba': { cx: 480, cy: 270 },
  'Santa Fe': { cx: 540, cy: 240 },
  'Mendoza': { cx: 370, cy: 320 },
  'Tucumán': { cx: 440, cy: 130 },
  'Salta': { cx: 460, cy: 60 },
  'Entre Ríos': { cx: 560, cy: 260 },
  'Misiones': { cx: 670, cy: 120 },
  'Corrientes': { cx: 600, cy: 180 },
  'Chaco': { cx: 545, cy: 120 },
  'Formosa': { cx: 555, cy: 75 },
  'Santiago del Estero': { cx: 490, cy: 150 },
  'San Juan': { cx: 360, cy: 220 },
  'San Luis': { cx: 420, cy: 300 },
  'La Rioja': { cx: 400, cy: 200 },
  'Catamarca': { cx: 410, cy: 140 },
  'Jujuy': { cx: 435, cy: 35 },
  'La Pampa': { cx: 445, cy: 400 },
  'Neuquén': { cx: 340, cy: 420 },
  'Río Negro': { cx: 400, cy: 490 },
  'Chubut': { cx: 380, cy: 590 },
  'Santa Cruz': { cx: 340, cy: 730 },
  'Tierra del Fuego': { cx: 400, cy: 920 },
};

function normalize(name) {
  return (name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

// Escala de calor Antológico: crema → coral → coral profundo.
const ESCALA = [[243, 217, 201], [232, 93, 74], [140, 46, 31]];
function colorCalor(t) {
  const x = Math.max(0, Math.min(1, t));
  const [a, b, u] = x < 0.5 ? [ESCALA[0], ESCALA[1], x / 0.5] : [ESCALA[1], ESCALA[2], (x - 0.5) / 0.5];
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * u));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

// Nombre de provincia del mapa a partir de la clave del enum (o de un nombre viejo).
function nombreProvincia(clave, viejo) {
  if (clave) {
    const p = provinciaPorClave(clave);
    const prov = p && PROVINCES.find(x => x.id === `AR-${p.iso}`);
    if (prov) return prov.name;
  }
  if (!viejo) return null;
  const norm = normalize(viejo);
  const aliased = PROVINCE_ALIASES[norm];
  const match = aliased
    ? PROVINCES.find(p => p.name === aliased)
    : PROVINCES.find(p => normalize(p.name) === norm || normalize(p.label) === norm);
  return match?.name ?? null;
}

const etiqueta = (name) => PROVINCES.find(p => p.name === name)?.label ?? name;

function BotonMapa({ onClick, title, disabled, children }) {
  return (
    <button onClick={onClick} title={title} disabled={disabled}
      className="w-8 h-8 rounded-lg bg-surface-0 border border-border shadow-sm flex items-center justify-center text-ink hover:bg-surface-200 transition-colors disabled:opacity-30">
      {children}
    </button>
  );
}

// data: espacios (con `provincia` de registro). conectados: tenants con el panel
// abierto ahora ({ espacioNombre, provincia, pais }).
export default function ArgentinaMap({ data = [], conectados = [] }) {
  const [modo, setModo] = useState('vivo'); // 'vivo' | 'registros'
  const [hovered, setHovered] = useState(null);
  const [vb, setVb] = useState(INITIAL_VB);
  const [arrastrando, setArrastrando] = useState(false);
  const svgRef = useRef(null);
  const dragRef = useRef(null);

  const zoom = INITIAL_VB.w / vb.w;

  const handleZoom = useCallback((factor) => {
    setVb(prev => {
      const newZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, (INITIAL_VB.w / prev.w) * factor));
      const newW = INITIAL_VB.w / newZoom;
      const newH = INITIAL_VB.h / newZoom;
      const cx = prev.x + prev.w / 2;
      const cy = prev.y + prev.h / 2;
      return { x: cx - newW / 2, y: cy - newH / 2, w: newW, h: newH };
    });
  }, []);

  const handlePointerDown = useCallback(e => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { px: e.clientX, py: e.clientY, vb: { ...vb } };
    setArrastrando(true);
  }, [vb]);

  const handlePointerMove = useCallback(e => {
    if (!dragRef.current) return;
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const dx = ((e.clientX - dragRef.current.px) / rect.width) * dragRef.current.vb.w;
    const dy = ((e.clientY - dragRef.current.py) / rect.height) * dragRef.current.vb.h;
    setVb({ ...dragRef.current.vb, x: dragRef.current.vb.x - dx, y: dragRef.current.vb.y - dy });
  }, []);

  const handlePointerUp = useCallback(() => { dragRef.current = null; setArrastrando(false); }, []);
  const resetView = useCallback(() => setVb(INITIAL_VB), []);

  // ── Registros: provincia donde se registró cada tenant ──
  const tenants = data.filter(d => !d.isSuperAdmin);
  const registros = {};
  tenants.forEach(d => {
    const n = nombreProvincia(d.provincia, d.geo?.provincia);
    if (n) registros[n] = (registros[n] || 0) + 1;
  });
  const totalReg = Object.values(registros).reduce((s, v) => s + v, 0);
  const sinReg = tenants.length - totalReg;

  // ── En vivo: dónde están conectados ahora ──
  const vivos = {};
  let vivosFuera = 0;
  conectados.forEach(c => {
    const n = c.pais === 'AR' ? nombreProvincia(c.provincia) : null;
    if (!n) { vivosFuera++; return; }
    (vivos[n] = vivos[n] || []).push(c.espacioNombre || 'Espacio sin nombre');
  });

  const enVivo = modo === 'vivo';
  const conteo = enVivo
    ? Object.fromEntries(Object.entries(vivos).map(([k, v]) => [k, v.length]))
    : registros;
  const maxCount = Math.max(1, ...Object.values(conteo));

  const fillDe = (name) => {
    const n = conteo[name] || 0;
    if (!n) return 'rgb(var(--color-surface-200))';
    if (enVivo) return 'rgba(232, 93, 74, 0.28)';
    return colorCalor(maxCount === 1 ? 0.6 : 0.15 + (n - 1) / (maxCount - 1) * 0.85);
  };

  const nHover = hovered ? conteo[hovered] || 0 : 0;

  return (
    <div className="flex flex-col gap-4">
      {/* Modo */}
      <div className="self-center inline-flex p-1 bg-surface-0 border border-border rounded-lg" role="tablist" aria-label="Qué mostrar en el mapa">
        {[['vivo', 'En vivo'], ['registros', 'Registros']].map(([k, label]) => (
          <button key={k} role="tab" aria-selected={modo === k} onClick={() => { setModo(k); setHovered(null); }}
            className={`flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md transition-colors ${
              modo === k ? 'bg-surface-200 text-ink' : 'text-ink-muted hover:text-ink'}`}>
            {k === 'vivo' && <span className="relative flex w-2 h-2">
              {conectados.length > 0 && <span className="absolute inline-flex w-full h-full rounded-full bg-[#E85D4A] opacity-60 animate-ping" />}
              <span className={`relative inline-flex w-2 h-2 rounded-full ${conectados.length > 0 ? 'bg-[#E85D4A]' : 'bg-ink-muted/40'}`} />
            </span>}
            {label}
            <span className="font-mono text-[10px] opacity-70">{k === 'vivo' ? conectados.length : totalReg}</span>
          </button>
        ))}
      </div>

      <div className="relative mx-auto w-full overflow-hidden rounded-lg border border-border bg-surface-0" style={{ maxWidth: 420 }}>
        <div className="absolute top-3 left-3 z-20 flex flex-col gap-1">
          <BotonMapa onClick={() => handleZoom(1.4)} title="Acercar">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/>
            </svg>
          </BotonMapa>
          <BotonMapa onClick={() => handleZoom(1 / 1.4)} title="Alejar">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="8" y1="11" x2="14" y2="11"/>
            </svg>
          </BotonMapa>
          <BotonMapa onClick={resetView} title="Restablecer" disabled={zoom === 1 && vb.x === INITIAL_VB.x && vb.y === INITIAL_VB.y}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>
            </svg>
          </BotonMapa>
        </div>

        {zoom > 1 && (
          <div className="absolute bottom-3 left-3 z-20 bg-surface-0/80 border border-border rounded px-1.5 py-0.5 text-[10px] font-mono text-ink-muted">
            {zoom.toFixed(1)}x
          </div>
        )}

        <svg
          ref={svgRef}
          viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
          className="w-full h-auto block select-none touch-none"
          style={{ cursor: arrastrando ? 'grabbing' : 'grab' }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          role="img"
          aria-label={enVivo ? 'Mapa de Argentina con los tenants conectados ahora' : 'Mapa de Argentina con la provincia de registro de cada tenant'}
        >
          {PROVINCES.map(prov => {
            const isHovered = hovered === prov.name;
            return (
              <path
                key={prov.id}
                d={prov.d}
                style={{
                  fill: fillDe(prov.name),
                  stroke: isHovered ? '#E85D4A' : 'rgb(var(--color-border))',
                  strokeWidth: isHovered ? 1.8 : 0.6,
                  transition: 'fill .25s ease',
                }}
                className="cursor-pointer"
                onMouseEnter={() => setHovered(prov.name)}
                onMouseLeave={() => setHovered(null)}
              />
            );
          })}
          {Object.entries(conteo).map(([name, total]) => {
            const center = PROVINCE_CENTERS[name];
            if (!center) return null;
            const r = Math.min(16, 7 + (total / maxCount) * 9);
            return (
              <g key={`${modo}-${name}`} onMouseEnter={() => setHovered(name)} onMouseLeave={() => setHovered(null)} className="cursor-pointer">
                {enVivo && <>
                  <circle cx={center.cx} cy={center.cy} r={r} className="mapa-pulso" style={{ fill: '#E85D4A' }} />
                  <circle cx={center.cx} cy={center.cy} r={r} className="mapa-pulso mapa-pulso-2" style={{ fill: '#E85D4A' }} />
                </>}
                <circle cx={center.cx} cy={center.cy} r={r}
                  style={{ fill: enVivo ? '#E85D4A' : '#1A1611', opacity: enVivo ? 0.95 : 0.82, stroke: '#FAF8F4', strokeWidth: 1.5 }} />
                <text x={center.cx} y={center.cy + 0.5} textAnchor="middle" dominantBaseline="central"
                  style={{ fill: '#FAF8F4', fontSize: r > 9 ? 10 : 8, fontWeight: 600, fontFamily: 'IBM Plex Mono, monospace', pointerEvents: 'none' }}>
                  {total}
                </text>
              </g>
            );
          })}
        </svg>

        {hovered && (
          <div className="absolute top-3 right-3 bg-[#1A1611] border border-white/10 rounded-lg px-3 py-2 text-xs text-[#EFE7D8] shadow-lg pointer-events-none z-10 max-w-[210px]">
            <p className="font-medium">{hovered}</p>
            <p className="mt-0.5 font-mono text-[#F0A493]">
              {nHover} {enVivo ? `conectado${nHover !== 1 ? 's' : ''} ahora` : `tenant${nHover !== 1 ? 's' : ''} registrado${nHover !== 1 ? 's' : ''}`}
            </p>
            {enVivo && vivos[hovered]?.length > 0 && (
              <ul className="mt-1 text-[10px] text-[#EFE7D8]/70 leading-snug">
                {vivos[hovered].slice(0, 5).map((n, i) => <li key={i} className="truncate">{n}</li>)}
                {vivos[hovered].length > 5 && <li>y {vivos[hovered].length - 5} más</li>}
              </ul>
            )}
          </div>
        )}

        {!enVivo && totalReg > 0 && (
          <div className="absolute bottom-3 right-3 z-10 bg-surface-0/90 border border-border rounded-md px-2 py-1.5 pointer-events-none">
            <div className="h-1.5 w-24 rounded-full" style={{ background: `linear-gradient(90deg, ${colorCalor(0)}, ${colorCalor(0.5)}, ${colorCalor(1)})` }} />
            <div className="flex justify-between mt-0.5 text-[9px] font-mono text-ink-muted"><span>1</span><span>{maxCount}</span></div>
          </div>
        )}
      </div>

      {enVivo ? (
        <div className="text-xs text-ink-muted text-center">
          {conectados.length === 0
            ? 'Ningún tenant tiene el panel abierto en este momento.'
            : <>
                <span className="font-mono text-ink">{conectados.length}</span> tenant{conectados.length !== 1 ? 's' : ''} con el panel abierto ahora
                {vivosFuera > 0 && <> · <span className="font-mono text-ink">{vivosFuera}</span> fuera de Argentina o sin ubicación</>}
              </>}
          <p className="mt-1 text-[10px] text-ink-muted/70">Se actualiza solo. Ubicación según la conexión de cada uno en este momento.</p>
        </div>
      ) : (
        <div className="text-xs text-ink-muted text-center">
          <span className="font-mono text-ink">{totalReg}</span> con provincia de registro
          {sinReg > 0 && <> · <span className="font-mono text-ink">{sinReg}</span> sin datos todavía</>}
          {totalReg === 0 && <p className="mt-1">La provincia se toma de la conexión del tenant la primera vez que usa el panel.</p>}
        </div>
      )}

      {Object.keys(conteo).length > 0 && (
        <div className="flex flex-col gap-1.5 mt-1">
          {Object.entries(conteo)
            .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
            .map(([prov, total]) => (
              <div key={prov} className="flex items-center gap-2" onMouseEnter={() => setHovered(prov)} onMouseLeave={() => setHovered(null)}>
                <span className={`text-xs flex-1 truncate ${hovered === prov ? 'text-primary' : 'text-ink'}`}>{etiqueta(prov)}</span>
                <div className="w-20 h-1.5 bg-surface-200 rounded-full overflow-hidden shrink-0">
                  <div className="h-full rounded-full" style={{ width: `${Math.round((total / maxCount) * 100)}%`, background: enVivo ? '#E85D4A' : colorCalor(0.15 + (total / maxCount) * 0.85) }} />
                </div>
                <span className="font-mono text-xs text-ink-muted w-6 text-right shrink-0">{total}</span>
              </div>
            ))}
        </div>
      )}

      <p className="text-[9px] text-ink-muted/40 text-center mt-1">Mapa: amcharts.com</p>
    </div>
  );
}
