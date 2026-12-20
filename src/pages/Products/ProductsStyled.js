import styled from 'styled-components';

export const GlobalProducts = styled.div`
  width: 100%;
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background:
    radial-gradient(circle at 96% -8%, rgba(136, 14, 46, 0.09), transparent 28%),
    #f6f7f9;
  text-align: left;
`;

export const ProductsHeader = styled.div`
  position: relative;
  z-index: 30;
  background: rgba(255, 255, 255, 0.88);
  backdrop-filter: blur(14px);
  flex-shrink: 0;
  border-bottom: 1px solid #e8e2e5;
  box-shadow: 0 3px 16px rgba(15, 23, 42, 0.05);
`;

export const ContainerCategory = styled.div`
  margin: 20px 0 26px;
`;

export const TitleCategory = styled.div`
  width: 100%;
  margin: 0 0 12px 0;
  font-weight: 900;
  font-size: 1.2rem;
  text-align: left;
  color: #4d0012; /* Color bordo */
`;

export const ContainerProducts = styled.div`
  padding: 16px 18px 140px;
  width: 100%;
  flex: 1;
  min-height: 0;
  box-sizing: border-box;
  overflow-y: auto;
  overflow-x: hidden;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  contain: paint;
  isolation: isolate;

  @media (max-width: 600px) {
    padding: 10px 10px 140px;
  }
`;

export const GridProducts = styled.div`
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 12px;
  width: 100%;
  text-align: left;

  @media (max-width: 768px) {
    gap: 12px;
    grid-template-columns: repeat(2, 1fr);
  }

  @media (max-width: 600px) {
    gap: 8px;
  }
`;

export const TitleProducts = styled.div`
  font-weight: bold;
  font-size: 2em;
  width: 90%;
  color: black;
  margin: 0.8em 0 0.2em 0;
  position: relative;
  display: flex;
  align-items: center;
`;

export const CardPlus = styled.div`
  position: absolute;
  display: flex;
  background: black;
  color: white;
  right: 0;
  font-weight: bold;
  transition: all 0.2s;
  border-radius: 10px;
  padding: 0.2em;
  cursor: pointer;

  &:hover {
  }
`;

// --- Headers de categoría ---
export const CategoryWrap = styled.section`
  scroll-margin-top: 8px;
  margin-bottom: 24px;
`;

export const CategoryHeader = styled.header`
  padding: 5px 2px 7px;
  background: transparent;
  border: 0;
  border-radius: 0;
  box-shadow: none;
  margin-bottom: 8px;
`;

export const CategoryTitle = styled.h3`
  margin: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  font-family: 'Inter', sans-serif;
  font-weight: 800;
  letter-spacing: 0.2px;
  font-size: 1.02rem;
  color: #3e000e;
`;

export const CategoryIcon = styled.span`
  width: 22px;
  height: 22px;
  border-radius: 8px;
  display: grid;
  place-items: center;
  background: #111;
  color: #fff;
  font-size: 12px;
  line-height: 1;
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.16);
`;

export const CategoryPill = styled.span`
  margin-left: auto;
  font-family: 'Inter', sans-serif;
  font-size: 0.75rem;
  font-weight: 700;
  color: #7f1d1d;
  background: #fff1f3;
  border: 1px solid #fecdd3;
  padding: 3px 8px;
  border-radius: 999px;
`;

export const CategoryUnderline = styled.div`
  height: 2px;
  border-radius: 999px;
  margin-top: 8px;
  background: linear-gradient(
    90deg,
    #7f001c 0%,
    #d91c4d 28%,
    rgba(217, 28, 77, 0.08) 76%,
    transparent 100%
  );
`;

export const TabContainer = styled.div`
  display: flex;
  gap: 7px;
  padding: 0 14px 12px;
  background: transparent;
`;

export const ChromeTab = styled.button`
  all: unset;
  box-sizing: border-box;
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 10px 16px;
  font-family: 'Inter', sans-serif;
  font-size: 0.92rem;
  font-weight: 800;
  letter-spacing: 0.2px;
  color: ${(p) => (p.$active ? '#ffffff' : '#475569')};
  background: ${(p) => (p.$active ? 'linear-gradient(135deg, #650017, #3e000e)' : '#f1f5f9')};
  border: 1px solid ${(p) => (p.$active ? '#650017' : '#e2e8f0')};
  border-radius: 10px;
  cursor: pointer;
  transition: all 0.18s ease;
  box-shadow: ${(p) => (p.$active ? '0 5px 12px rgba(77, 0, 18, 0.2)' : '0 1px 2px rgba(15, 23, 42, 0.025)')};
  text-align: center;
  user-select: none;

  &:hover {
    background: ${(p) => (p.$active ? 'linear-gradient(135deg, #78001c, #4d0012)' : '#ffffff')};
    color: ${(p) => (p.$active ? '#ffffff' : '#1e293b')};
    border-color: ${(p) => (p.$active ? '#78001c' : '#cbd5e1')};
  }

  &:active {
    transform: scale(0.98);
  }

  @media (max-width: 600px) {
    padding: 9px 10px;
    font-size: 0.82rem;
  }
`;
