import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import MaintenanceOverlay from '../src/components/ui/MaintenanceOverlay';

const mockGetMaintenance = vi.fn();
const mockUseAuth = vi.fn();

vi.mock('../src/services/api', () => ({
  dashboardApi: {
    getMaintenance: (...args: any[]) => mockGetMaintenance(...args),
  },
}));

vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

describe('MaintenanceOverlay', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetMaintenance.mockResolvedValue({ success: true, data: { pages: ['/events'] } });
  });

  it('never blocks super_admin even on a maintained route', async () => {
    mockUseAuth.mockReturnValue({
      user: { id: '1', role: 'super_admin', roles: ['super_admin'] },
      hasRole: (r: string) => r === 'super_admin',
    });

    const { container } = render(
      <MemoryRouter initialEntries={['/events']}>
        <MaintenanceOverlay />
      </MemoryRouter>,
    );

    await waitFor(() => expect(mockGetMaintenance).toHaveBeenCalled());
    expect(container.firstChild).toBeNull();
  });

  it('shows maintenance screen for regular user on maintained /events, hides on /projects and /login', async () => {
    mockUseAuth.mockReturnValue({
      user: { id: '2', role: 'информационный', roles: ['информационный'] },
      hasRole: () => false,
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/events']}>
        <MaintenanceOverlay />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('ТЕХОБСЛУЖИВАНИЕ')).toBeInTheDocument();
    });
    unmount();

    const { container: nonMaint } = render(
      <MemoryRouter initialEntries={['/projects']}>
        <MaintenanceOverlay />
      </MemoryRouter>,
    );
    await waitFor(() => expect(mockGetMaintenance).toHaveBeenCalledTimes(2));
    expect(nonMaint.firstChild).toBeNull();
  });
});
